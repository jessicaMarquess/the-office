import { decodeAttachment } from '../attachments.js';
import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type AgentId, AgentId as AgentIds, Changes, Check, type CreateProject, type Decision, DeliveryOutput, type Gate, type NewEvent, type Notice, Plan, type Project, type RunKind, RunOutput,
} from '@office/contracts';
import { z } from 'zod';
import { Subject } from 'rxjs';
import { config } from '../config.js';
import { Db } from '../db.js';
import { EventsService } from '../events.service.js';
import type { Approval, Prisma, Project as ProjectRow, Run, Task } from '../generated/client.js';
import { paid, type RunInput } from '../runners/runner.js';
import { finalDir, freeFolder, openRepo, repoPath, runCommand, workDir } from '../workspace.js';

type Tx = Prisma.TransactionClient;
type Found = Omit<z.infer<typeof Problem>, 'problem'>;
type Step = { tx: Tx; project: ProjectRow; say(event: NewEvent | Notice): Promise<void> };

/** O que a aprovação do merge guarda. Antes da T07 era só a lista de arquivos. */
const MergeData = z.object({ changes: Changes.optional(), checks: z.array(Check).default([]), warnings: z.array(z.string()).default([]) });
const mergeData = (data: unknown) => MergeData.parse(data && typeof data === 'object' && 'total' in data ? { changes: data } : data);
/** Problema achado depois do código: a Jessica pode seguir assim mesmo. */
const Problem = z.object({ after: z.enum(['testes', 'revisao']), problem: z.string(), failed: z.array(z.string()) });

const ACTIVE = ['rodando', 'aguardando'];
const MAX_FAILURES = 2;
/** Com menos que isto a etapa só gastaria o resto sem terminar. */
const MIN_RUN_MICROS = 50_000;
const micros = (usd: number) => Math.round(usd * 1e6);
const CREATE_LOCK = 730_123;
const NAMES: Record<AgentId, string> = { pm: 'Neuza', design: 'Adalberto', dev1: 'Creusa', dev2: 'Genivaldo', qa: 'Waldisney', rev: 'Zuleide' };

/**
 * A máquina de estados. Toda mudança passa por `step`: trava o projeto, grava estado, próxima execução e
 * eventos na mesma transação e só então avisa. Se o servidor cair, ou tudo valeu ou nada valeu.
 */
@Injectable()
export class OrchestratorService {
  /** Há algo novo na fila. */
  readonly wake = new Subject<void>();
  /** Projeto cancelado: o executor interrompe o que estiver rodando. */
  readonly cancelled = new Subject<string>();

  constructor(
    @Inject(Db) private readonly db: Db,
    @Inject(EventsService) private readonly events: EventsService,
  ) {}

  /* ---------- pedidos da Jessica ---------- */

  async create({ prompt, repo, attachments = [] }: CreateProject, idempotencyKey?: string): Promise<Project> {
    if (repo && config.engine !== 'claude') throw new BadRequestException('Projeto existente só com ENGINE=claude');
    const files = attachments.map(decodeAttachment);
    const source = repo ? await openRepo(repo) : {};
    const id = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${CREATE_LOCK})`;
      if (idempotencyKey) {
        const same = await tx.project.findUnique({ where: { idempotencyKey } });
        if (same) return same.id;
      }
      const active = await tx.project.findFirst({ where: { status: { in: ACTIVE } } });
      if (active) throw new ConflictException({ message: 'Já existe um projeto em andamento', projectId: active.id });
      const project = await tx.project.create({ data: { prompt, idempotencyKey, engine: config.engine, repo, ...source } });
      if (files.length) await tx.attachment.createMany({ data: files.map((file) => ({ ...file, projectId: project.id })) });
      const task = await tx.task.create({
        data: { projectId: project.id, key: '_plano', agent: 'pm', title: 'Plano do projeto', acceptance: [], paths: [] },
      });
      await this.queue(tx, task, 'plano');
      return project.id;
    });
    this.wake.next();
    return this.get(id);
  }

  async get(id: string): Promise<Project> {
    // Projeto e aprovação são duas consultas: a foto única evita ver "rodando" com aprovação já pendente.
    const p = await this.db.$transaction(
      async (tx) => {
        const row = await tx.project.findUnique({
          where: { id },
          include: { approvals: { where: { decision: null }, orderBy: { createdAt: 'asc' }, take: 1 } },
        });
        return row && { ...row, spent: await spent(tx, id) };
      },
      { isolationLevel: 'RepeatableRead' },
    );
    if (!p) throw new NotFoundException('Projeto não encontrado');
    const a = p.approvals[0];
    return {
      id: p.id,
      prompt: p.prompt,
      stage: p.stage as Project['stage'],
      status: p.status as Project['status'],
      paused: p.paused,
      approval: a
        ? {
            id: a.id, gate: a.gate as Gate, title: a.title, summary: a.summary,
            plan: a.gate === 'plano' && a.data ? Plan.parse(a.data) : undefined,
            ...(a.gate === 'merge' && a.data ? mergeData(a.data) : {}),
            ...(a.gate === 'ajuda' && a.data ? { canAccept: true } : {}),
          }
        : null,
      engine: p.engine as Project['engine'],
      folder: p.folder && (p.status !== 'concluido' ? workDir(p.folder) : p.repo ? repoPath(p.repo) : finalDir(p.folder)),
      repo: p.repo,
      branch: p.status === 'concluido' ? p.branch : null,
      runCommand: p.status === 'concluido' && p.folder && !p.repo ? runCommand(p.folder) : null,
      skipped: p.skipped,
      spentUsd: p.spent / 1e6,
      budgetUsd: config.projectBudgetUsd,
      createdAt: p.createdAt.toISOString(),
    };
  }

  async setPaused(id: string, paused: boolean): Promise<Project> {
    await this.step(id, async ({ tx, project, say }) => {
      if (!ACTIVE.includes(project.status)) throw new ConflictException('O projeto já terminou');
      if (project.paused === paused) return;
      await tx.project.update({ where: { id }, data: { paused } });
      await say({ notice: paused ? 'pausado' : 'retomado' });
    });
    return this.get(id);
  }

  async cancel(id: string): Promise<Project> {
    await this.step(id, async ({ tx, project, say }) => {
      if (project.status === 'cancelado') return;
      if (project.status === 'concluido') throw new ConflictException('O projeto já foi concluído');
      const now = new Date();
      await tx.run.updateMany({ where: { projectId: id, status: { in: ['fila', 'executando'] } }, data: { status: 'cancelada', finishedAt: now } });
      await tx.approval.updateMany({ where: { projectId: id, decision: null }, data: { decision: 'cancelado', decidedAt: now } });
      for (const agent of AgentIds.options) await say({ agent, state: 'cafe', text: '', status: 'cancelado' });
    });
    this.cancelled.next(id);
    return this.get(id);
  }

  async decide(approvalId: string, input: Decision): Promise<Project> {
    const found = await this.db.approval.findUnique({ where: { id: approvalId } });
    if (!found) throw new NotFoundException('Aprovação não encontrada');
    await this.step(found.projectId, async (s) => {
      const a = await s.tx.approval.findUniqueOrThrow({ where: { id: approvalId } });
      const feedback = input.decision === 'ajustar' ? input.feedback : null;
      const agent = (a.gate === 'merge' && input.decision === 'ajustar' && input.agent) || null;
      if (a.decision) {
        if (a.decision === input.decision && a.feedback === feedback && a.agent === agent) return; // clique repetido
        throw new ConflictException('Esta decisão já foi tomada');
      }
      if (a.gate === 'ajuda' && input.decision === 'aprovado' && !a.data) throw new BadRequestException('Diga o que a equipe deve fazer');
      if (a.gate === 'merge' && input.decision === 'ajustar' && !input.agent) throw new BadRequestException('Escolha quem faz o ajuste');

      await s.tx.approval.update({ where: { id: a.id }, data: { decision: input.decision, feedback, agent, decidedAt: new Date() } });
      if (!(await s.tx.approval.count({ where: { projectId: s.project.id, decision: null } })))
        await s.tx.project.update({ where: { id: s.project.id }, data: { status: 'rodando' } });

      if (input.decision === 'ajustar') await this.adjust(s, a, input);
      else if (a.gate === 'plano') await this.planApproved(s, Plan.parse(a.data));
      else if (a.gate === 'ajuda') await this.goAhead(s, a);
      else await this.mergeApproved(s);
    });
    return this.get(found.projectId);
  }

  private async adjust(s: Step, a: Approval, input: Extract<Decision, { decision: 'ajustar' }>) {
    if (a.gate === 'merge') {
      const task = await s.tx.task.findFirst({ where: { projectId: s.project.id, agent: input.agent }, orderBy: { createdAt: 'desc' } });
      if (!task) throw new BadRequestException(`${NAMES[input.agent!]} não tem tarefa neste projeto`);
      await s.say({ agent: 'rev', state: 'cafe', text: '', status: 'rodando' });
      return this.again(s, task, 'codigo', input.feedback, 1);
    }
    const task = await s.tx.task.findUniqueOrThrow({ where: { id: a.taskId! } });
    const kind = a.kind as RunKind;
    await s.say({ agent: agentFor(task, kind), state: 'lendo', text: 'Lendo o que você pediu', speech: 'Deixa comigo!', status: await this.status(s) });
    await this.again(s, task, kind, input.feedback, 1);
  }

  /** Depois dos testes ainda falta a Zuleide olhar; depois dela, a tarefa conta como feita. */
  private async goAhead(s: Step, a: Approval) {
    const task = await s.tx.task.findUniqueOrThrow({ where: { id: a.taskId! } });
    const { after } = Problem.parse(a.data);
    await s.say({ agent: agentFor(task, a.kind as RunKind), state: 'cafe', text: `Seguindo assim mesmo: ${task.title}`, status: await this.status(s) });
    if (after === 'testes') return this.queue(s.tx, task, 'revisao');
    return this.taskDone(s, task);
  }

  private async planApproved(s: Step, plan: Plan) {
    if (s.project.engine === 'claude')
      await s.tx.project.update({
        where: { id: s.project.id },
        data: s.project.repo ? { branch: `escritorio/${plan.name ?? 'mudancas'}` } : { folder: freeFolder(plan.name ?? 'projeto') },
      });
    const tasks = await s.tx.task.findMany({ where: { projectId: s.project.id, agent: { not: 'pm' } }, orderBy: { createdAt: 'asc' } });
    const design = tasks.find((t) => t.agent === 'design');
    if (design) {
      await s.say({ agent: 'pm', state: 'entregando', target: 'design', text: 'Passando o briefing', speech: 'Adalberto, é com você!', stage: 'design', status: 'rodando' });
      await this.queue(s.tx, design, 'design');
    } else await this.startCoding(s, 'pm', tasks);
    await s.say({ agent: 'pm', state: 'cafe', text: '' });
  }

  private async startCoding(s: Step, from: AgentId, tasks: Task[]) {
    const devs = tasks.filter((t) => t.agent !== 'design');
    for (const agent of new Set(devs.map((t) => t.agent as AgentId)))
      await s.say({ agent: from, state: 'entregando', target: agent, text: `Passando a tarefa para ${NAMES[agent]}`, speech: `É com você, ${NAMES[agent]}!`, stage: 'codigo', status: 'rodando' });
    // Uma tarefa por dev de cada vez: a próxima só sai quando a anterior for aprovada.
    for (const t of devs) if (devs.find((d) => d.agent === t.agent) === t) await this.queue(s.tx, t, 'codigo');
  }

  private async mergeApproved(s: Step) {
    const task = await s.tx.task.findFirstOrThrow({ where: { projectId: s.project.id, key: '_plano' } });
    await s.tx.run.create({ data: { projectId: s.project.id, taskId: task.id, agent: 'rev', kind: 'entrega', round: await this.nextRound(s, task, 'entrega') } });
    await s.say({ agent: 'rev', state: 'lendo', text: 'Preparando a entrega', stage: 'entrega', status: 'rodando' });
  }

  /* ---------- fila ---------- */

  /** Pega a próxima execução liberada. Cada personagem faz uma coisa por vez. */
  async claim(): Promise<{ run: Run; input: RunInput } | null> {
    const waiting = await this.db.run.findMany({
      where: { status: 'fila', project: { status: 'rodando', paused: false } },
      orderBy: { createdAt: 'asc' },
      take: 20,
    });
    for (const { id, projectId } of waiting) {
      const got = await this.step(projectId, async ({ tx, project, say }) => {
        const run = await tx.run.findUnique({ where: { id }, include: { task: true } });
        if (run?.status !== 'fila' || project.status !== 'rodando' || project.paused) return null;
        if (await tx.run.count({ where: { projectId, agent: run.agent, status: 'executando' } })) return null;
        const kind = run.kind as RunKind;
        let reserve = 0;
        if (paid(project.engine, kind)) {
          // Reserva que sobrou de uma queda: não dá para saber quanto foi, então conta inteira.
          await tx.run.update({ where: { id }, data: { costMicros: { increment: run.reservedMicros }, reservedMicros: 0 } });
          // Zero deixa a execução começar: ela pode já ter um commit gravado. Sem ele, o motor pede ajuda.
          const left = Math.min(micros(config.projectBudgetUsd) - (await spent(tx, projectId)), micros(config.runBudgetUsd));
          reserve = left < MIN_RUN_MICROS ? 0 : left;
        }
        const claimed = await tx.run.update({
          where: { id },
          data: { status: 'executando', attempt: { increment: 1 }, reservedMicros: reserve, heartbeatAt: new Date() },
        });
        const { task } = run;
        const start = START[kind](task.title);
        await say({ agent: run.agent as AgentId, ...start });
        const input: RunInput = {
          attachments: paid(project.engine, kind) && kind !== 'revisao'
            ? await tx.attachment.findMany({ where: { projectId }, orderBy: { position: 'asc' } })
            : [],
          runId: id, projectId, kind, engine: project.engine as RunInput['engine'], folder: project.folder,
          repo: project.repo ? { name: project.repo, base: project.base!, branch: project.branch ?? 'escritorio/mudancas' } : null, budgetUsd: reserve / 1e6, agent: run.agent as AgentId, prompt: project.prompt, round: run.round,
          task: { key: task.key, title: task.title, acceptance: task.acceptance as string[], paths: task.paths as string[] },
          ...(await context(tx, projectId, task)),
          feedback: task.feedback, lastError: run.error, sessionId: run.sessionId,
        };
        return { run: claimed, input };
      }, false);
      if (got) return got;
    }
    return null;
  }

  /** Evento de uma execução. Devolve false se ela já não vale (cancelada ou assumida por outro). */
  async report(run: Run, event: NewEvent): Promise<boolean> {
    return this.step(run.projectId, async ({ tx, say }) => {
      if (!(await this.owns(tx, run))) return false;
      await say(event);
      return true;
    }, false);
  }

  async finish(run: Run, raw: unknown): Promise<void> {
    const parsed = RunOutput[run.kind as RunKind].safeParse(raw);
    if (!parsed.success)
      return this.fail(run, 'Resposta fora do formato: ' + parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; '));
    await this.step(run.projectId, async (s) => {
      if (!(await this.owns(s.tx, run))) return;
      await s.tx.run.update({ where: { id: run.id }, data: { status: 'concluida', output: parsed.data, error: null, finishedAt: new Date() } });
      const task = await s.tx.task.findUniqueOrThrow({ where: { id: run.taskId } });
      await this.next(s, task, run.kind as RunKind, parsed.data);
    });
  }

  async fail(run: Run, error: string, mayRetry = true): Promise<void> {
    await this.step(run.projectId, async (s) => {
      if (!(await this.owns(s.tx, run))) return;
      const failures = run.failures + 1;
      const retry = mayRetry && failures < MAX_FAILURES;
      await s.tx.run.update({
        where: { id: run.id },
        data: { status: retry ? 'fila' : 'falhou', failures, error: error.slice(0, 2000), finishedAt: retry ? null : new Date() },
      });
      if (retry) return;
      const task = await s.tx.task.findUniqueOrThrow({ where: { id: run.taskId } });
      const kind = run.kind as RunKind;
      await this.askHelp(s, task, kind, error, kind === 'testes' || kind === 'revisao' ? { after: kind, failed: [] } : undefined);
    });
  }

  /** Execuções que passaram do prazo sem dar sinal. */
  expired(): Promise<Run[]> {
    return this.db.run.findMany({ where: { status: 'executando', heartbeatAt: { lt: deadline() } } });
  }

  /** Volta para a fila com o mesmo id e a mesma sessão, se ainda estiver sem sinal depois de travar o projeto. */
  async reclaim(run: Run): Promise<void> {
    await this.step(run.projectId, async ({ tx }) => {
      if (!(await this.owns(tx, run))) return;
      await tx.run.updateMany({ where: { id: run.id, heartbeatAt: { lt: deadline() } }, data: { status: 'fila' } });
    }, false);
  }

  /* ---------- o que vem depois de cada etapa ---------- */

  private async next(s: Step, task: Task, kind: RunKind, output: unknown) {
    const agent = task.agent as AgentId;
    switch (kind) {
      case 'plano': {
        const plan = output as Plan;
        await s.tx.task.deleteMany({ where: { projectId: s.project.id, agent: { not: 'pm' } } });
        // createdAt em ordem: as tarefas seguem a ordem do plano.
        for (const [i, t] of plan.tasks.entries())
          await s.tx.task.create({ data: { ...t, projectId: s.project.id, createdAt: new Date(Date.now() + i) } });
        return this.ask(s, 'pm', { gate: 'plano', title: 'Neuza terminou o plano', summary: plan.summary, data: plan, taskId: task.id, kind }, 'Chefe, aprova?');
      }
      case 'design': {
        await s.tx.task.update({ where: { id: task.id }, data: { done: true } });
        await this.startCoding(s, 'design', await s.tx.task.findMany({ where: { projectId: s.project.id, agent: { not: 'pm' } }, orderBy: { createdAt: 'asc' } }));
        return s.say({ agent: 'design', state: 'cafe', text: '' });
      }
      case 'codigo':
        await s.say({ agent, state: 'entregando', target: 'qa', text: `Mandando para os testes: ${task.title}`, speech: 'Testa pra mim?' });
        await s.say({ agent, state: 'cafe', text: '' });
        return this.queue(s.tx, task, 'testes');
      case 'testes': {
        const { ok, summary, checks = [] } = RunOutput.testes.parse(output);
        const ran = checks.some((c) => c.status !== 'nao-verificado');
        const all = checks.every((c) => c.status === 'passou');
        await s.say(
          ok
            ? {
                agent: 'qa', state: 'entregando', target: 'rev', stage: 'revisao',
                text: `${all ? 'Testes passaram' : ran ? 'Testes com ressalvas' : 'Não deu para testar'}: ${task.title}`,
                speech: all ? 'Passou tudo, Zu!' : ran ? 'Passou, com ressalvas' : 'Não deu pra testar, Zu',
              }
            : { agent: 'qa', state: 'entregando', target: agent, text: `Testes falharam: ${task.title}`, speech: 'Não passou, volta!' },
        );
        await s.say({ agent: 'qa', state: 'cafe', text: '' });
        return ok ? this.queue(s.tx, task, 'revisao') : this.fix(s, task, `Os testes falharam: ${summary}`, { after: kind, failed: checks.flatMap((c) => (c.status === 'falhou' && c.failure ? [c.failure] : [])) });
      }
      case 'revisao': {
        const { approved, issues } = output as { approved: boolean; issues: { file: string; problem: string; fix: string }[] };
        if (!approved) {
          await s.say({ agent: 'rev', state: 'entregando', target: agent, text: `Pediu correção: ${issues[0]!.problem}`, speech: 'Falta corrigir isso aqui' });
          await s.say({ agent: 'rev', state: 'cafe', text: '' });
          return this.fix(s, task, 'A Zuleide pediu correção:\n' + issues.map((i) => `${i.file}: ${i.problem}. ${i.fix}`).join('\n'), { after: kind, failed: [] });
        }
        return this.taskDone(s, task);
      }
      case 'entrega':
        if (s.project.repo) await s.tx.project.update({ where: { id: s.project.id }, data: { branch: DeliveryOutput.parse(output).branch } });
        for (const a of AgentIds.options)
          await s.say({ agent: a, state: 'festa', text: a === 'pm' ? 'Projeto entregue' : 'Comemorando', stage: 'concluido', status: 'concluido' });
    }
  }

  /** Tarefa aprovada: a dev pega a próxima ou, se era a última, a Jessica decide a entrega. */
  private async taskDone(s: Step, task: Task) {
    await s.tx.task.update({ where: { id: task.id }, data: { done: true } });
    const all = await s.tx.task.findMany({ where: { projectId: s.project.id, agent: { not: 'pm' } }, orderBy: { createdAt: 'asc' } });
    const left = all.filter((t) => !t.done);
    if (left.length) {
      const next = left.find((t) => t.agent === task.agent);
      if (next) {
        await s.say({ agent: 'rev', state: 'entregando', target: next.agent as AgentId, text: `Próxima tarefa: ${next.title}`, speech: 'Pode ir pra próxima!', stage: 'codigo' });
        await this.queue(s.tx, next, 'codigo');
      }
      return s.say({ agent: 'rev', state: 'cafe', text: `Tarefa encerrada: ${task.title}` });
    }
    const names = `Tarefas feitas: ${all.map((t) => t.title).join(', ')}.`;
    if (s.project.engine !== 'claude')
      return this.ask(s, 'rev', { gate: 'merge', title: 'Zuleide aprovou o código', summary: names }, 'Posso fazer o merge?', 'entrega');

    const code = await s.tx.run.findFirst({ where: { projectId: s.project.id, kind: 'codigo', status: 'concluida' }, orderBy: { finishedAt: 'desc' } });
    // Só vale o teste desta rodada: um resultado antigo diria que passou um código que mudou.
    const { checks: ran } = await context(s.tx, s.project.id, task);
    const checks: Check[] = ran.length ? ran : [{ name: 'testes', status: 'nao-verificado', detail: 'Os testes não chegaram a rodar no código final' }];
    const warnings = await this.warnings(s);
    const summary = [
      checks.every((c) => c.status === 'passou') ? 'O Waldisney rodou os testes que o projeto tem e todos passaram.'
        : checks.some((c) => c.status !== 'nao-verificado') ? 'Nem tudo passou nos testes: veja abaixo.' : 'Ninguém conseguiu rodar os testes deste projeto: o motivo está abaixo.',
      warnings.length ? 'Você mandou seguir com problemas em aberto.' : 'A Zuleide revisou e aprovou.',
      s.project.repo ? 'Aprovar cria uma branch no seu projeto, sem mexer na que está aberta.' : 'Abra os arquivos e veja se ficou do seu jeito.',
      names,
    ].join(' ');
    return this.ask(s, 'rev', {
      gate: 'merge', title: warnings.length ? 'Confira antes da entrega' : 'Zuleide aprovou o código', summary,
      data: { changes: RunOutput.codigo.parse(code?.output).changes, checks, warnings },
    }, 'Dá uma olhada, chefe?', 'entrega');
  }

  /** Problemas que a Jessica aceitou e ninguém mexeu desde então. */
  private async warnings(s: Step): Promise<string[]> {
    const accepted = await s.tx.approval.findMany({ where: { projectId: s.project.id, gate: 'ajuda', decision: 'aprovado' }, orderBy: { decidedAt: 'asc' } });
    const open: string[] = [];
    for (const a of accepted)
      if (!(await s.tx.run.count({ where: { taskId: a.taskId!, kind: 'codigo', createdAt: { gt: a.decidedAt! } } }))) open.push(Problem.parse(a.data).problem);
    return open;
  }

  private async fix(s: Step, task: Task, feedback: string, found: Found) {
    if (task.tries >= config.maxTries) return this.askHelp(s, task, 'codigo', feedback, found);
    await this.again(s, task, 'codigo', feedback, task.tries + 1);
  }

  private async again(s: Step, task: Task, kind: RunKind, feedback: string, tries: number) {
    const updated = await s.tx.task.update({ where: { id: task.id }, data: { round: { increment: 1 }, tries, feedback, done: false } });
    await this.queue(s.tx, updated, kind);
  }

  private askHelp(s: Step, task: Task, kind: RunKind, reason: string, found?: Found) {
    const who = agentFor(task, kind);
    return this.ask(s, who, { gate: 'ajuda', title: `${NAMES[who]} precisa de ajuda`, summary: `${task.title}. ${reason}`.slice(0, 1500), taskId: task.id, kind, data: found && { ...found, problem: `${task.title}: ${reason}`.slice(0, 600) } }, 'Travei aqui, chefe');
  }

  private async ask(s: Step, agent: AgentId, data: Omit<Prisma.ApprovalUncheckedCreateInput, 'projectId'>, speech: string, stage?: NewEvent['stage']) {
    await s.tx.approval.create({ data: { ...data, projectId: s.project.id } });
    await s.say({ agent, state: 'aguardando', text: 'Esperando você', speech, stage, status: 'aguardando' });
  }

  /* ---------- apoio ---------- */

  private queue(tx: Tx, task: Task, kind: RunKind) {
    return tx.run.create({ data: { projectId: task.projectId, taskId: task.id, agent: agentFor(task, kind), kind, round: task.round } });
  }

  private async nextRound(s: Step, task: Task, kind: RunKind) {
    return 1 + (await s.tx.run.count({ where: { taskId: task.id, kind } }));
  }

  private async status(s: Step) {
    return (await s.tx.project.findUniqueOrThrow({ where: { id: s.project.id } })).status as Project['status'];
  }

  private async owns(tx: Tx, run: Run) {
    return !!(await tx.run.count({ where: { id: run.id, status: 'executando', attempt: run.attempt } }));
  }

  /** Sempre trava o projeto primeiro: é o que evita deadlock e mantém o seq dos eventos em ordem. */
  private async step<T>(projectId: string, work: (s: Step) => Promise<T>, wake = true): Promise<T> {
    const result = await this.db.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<unknown[]>`SELECT 1 FROM "Project" WHERE id = ${projectId}::uuid FOR UPDATE`;
      if (!locked.length) throw new NotFoundException('Projeto não encontrado');
      const project = await tx.project.findUniqueOrThrow({ where: { id: projectId } });
      return work({
        tx,
        project,
        say: (event) =>
        this.events.write(
          tx,
          projectId,
          'notice' in event ? event : { ...event, text: clip(event.text, 300), speech: event.speech && clip(event.speech, 60) },
        ),
      });
    });
    this.events.notify(projectId);
    if (wake) this.wake.next();
    return result;
  }
}

/** Gasto do projeto, contando o que está reservado. */
async function spent(tx: Tx, projectId: string): Promise<number> {
  const { _sum } = await tx.run.aggregate({ where: { projectId }, _sum: { costMicros: true, reservedMicros: true } });
  return (_sum.costMicros ?? 0) + (_sum.reservedMicros ?? 0);
}

/** O que as etapas anteriores deixaram para esta. */
async function context(tx: Tx, projectId: string, task: Task): Promise<Pick<RunInput, 'guide' | 'checks' | 'accepted' | 'packages'>> {
  const last = (where: Prisma.RunWhereInput) => tx.run.findFirst({ where: { projectId, status: 'concluida', ...where }, orderBy: { finishedAt: 'desc' } });
  const design = await last({ kind: 'design' });
  const tests = await last({ kind: 'testes', taskId: task.id, round: task.round });
  const accepted = await tx.approval.findMany({ where: { projectId, gate: 'ajuda', decision: 'aprovado' } });
  const plan = await tx.approval.findFirst({ where: { projectId, gate: 'plano', decision: 'aprovado' }, orderBy: { decidedAt: 'desc' } });
  return {
    // Só o que ela aprovou: nada escrito depois pelos agentes aumenta a lista.
    packages: (plan && Plan.parse(plan.data).packages) ?? [],
    guide: (design && RunOutput.design.parse(design.output).guide) ?? null,
    checks: (tests && RunOutput.testes.parse(tests.output).checks) ?? [],
    accepted: accepted.flatMap((a) => Problem.parse(a.data).failed),
  };
}

const deadline = () => new Date(Date.now() - config.leaseMs);

/** O balão e o diário são curtos; o texto inteiro fica na tarefa e na aprovação. */
const clip = (text: string, max: number) => (text.length > max ? text.slice(0, max - 1) + '…' : text);

function agentFor(task: Task, kind: RunKind): AgentId {
  if (kind === 'testes') return 'qa';
  if (kind === 'revisao' || kind === 'entrega') return 'rev';
  return task.agent as AgentId;
}

const START: Record<RunKind, (title: string) => Pick<NewEvent, 'state' | 'text' | 'speech' | 'stage'>> = {
  plano: () => ({ state: 'lendo', text: 'Lendo o pedido', speech: 'Deixa eu ler o pedido', stage: 'plano' }),
  design: (t) => ({ state: 'lendo', text: `Começando: ${t}` }),
  codigo: (t) => ({ state: 'lendo', text: `Lendo a tarefa: ${t}` }),
  testes: (t) => ({ state: 'testando', text: `Testando: ${t}` }),
  revisao: (t) => ({ state: 'revisando', text: `Revisando: ${t}` }),
  entrega: () => ({ state: 'lendo', text: 'Fazendo a entrega' }),
};
