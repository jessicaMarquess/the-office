import { createHash } from 'node:crypto';
import { mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { DesignOutput, Plan, ReviewIssues, WorkOutput } from '@office/contracts';
import { z } from 'zod';
import { config } from '../config.js';
import { changes, commit, diff, isSecret, prepare } from '../workspace.js';
import { clearContainers, docker, locked, removeContainer } from './docker.js';
import { NeedsHelp } from './errors.js';
import { codePrompt, designPrompt, planPrompt, type Prompt, reviewPrompt } from './prompts.js';
import type { AgentRunner, RunContext, RunInput } from './runner.js';

const MAX_LINE = 1024 * 1024;
/** Diff maior que isto não vai no pedido: a Zuleide recebe a lista e abre o que precisar. */
const MAX_DIFF = 60 * 1024;

/** O que o container manda, uma linha por mensagem. É conteúdo de agente: nada passa sem validar. */
const Message = z.union([
  z.object({ type: z.literal('tool'), tool: z.string().max(40), file: z.string().max(500).optional() }),
  z.object({ type: z.literal('result'), ok: z.literal(true), output: z.unknown(), costUsd: z.number().nonnegative() }),
  z.object({
    type: z.literal('result'), ok: z.literal(false), reason: z.enum(['orcamento', 'voltas', 'erro']),
    message: z.string().max(4000), costUsd: z.number().nonnegative().nullable(),
  }),
]);
type Result = Extract<z.infer<typeof Message>, { type: 'result' }>;

// Cada escritório limpa apenas os temporários das próprias execuções.
const prefix = 'office-refs-' + createHash('sha256').update(config.deliveriesDir).digest('hex') + '-';
const remove = (dir: string) => rm(dir, { recursive: true, force: true });

export class ClaudeRunner implements AgentRunner {
  async start(): Promise<void> {
    if (config.engine !== 'claude') return;
    for (const entry of await readdir(tmpdir(), { withFileTypes: true }))
      if (entry.isDirectory() && entry.name.startsWith(prefix)) await remove(join(tmpdir(), entry.name));
    if (config.agentCommand) return;
    await clearContainers();
  }

  async run(input: RunInput, ctx: RunContext): Promise<unknown> {
    const spending = { started: false };
    try {
      return await this.work(input, ctx, spending);
    } finally {
      // Parou antes de o agente começar: nada foi gasto, então devolve a reserva.
      if (!spending.started) await ctx.saveCost(0);
    }
  }

  private async work(input: RunInput, ctx: RunContext, spending: { started: boolean }): Promise<unknown> {
    if (input.kind === 'plano') {
      const { repo, folder } = input;
      const copy = repo && folder ? await prepare(folder, input.projectId, input.runId, repo) : undefined;
      const plan = Plan.parse(await this.ask(planPrompt(input), input, ctx, spending, copy?.dir));
      if ((plan.attachmentNotes?.length ?? 0) !== input.attachments.length)
        throw new Error('O plano precisa de uma leitura por anexo.');
      const other = plan.tasks.find((t) => t.agent === 'dev2');
      if (other) throw new Error(`A tarefa ${other.key} precisa ser da dev1`);
      if (repo)
        for (const path of plan.tasks.filter((t) => t.agent === 'dev1').flatMap((t) => t.paths)) {
          const clean = path.replace(/^(\.\/)+/, '').replace(/\/+$/, '');
          if (isSecret(clean) || copy?.hidden.some((h) => clean === h || clean.startsWith(h + '/'))) throw new Error(`O plano não pode mexer em ${path}`);
          if (toRegExp(path).test('qualquer/coisa.xyz')) throw new Error(`"${path}" libera o projeto inteiro: diga quais arquivos ou pastas`);
        }
      return plan;
    }
    if (input.kind === 'design' && input.folder) {
      const copy = input.repo ? await prepare(input.folder, input.projectId, input.runId, input.repo) : undefined;
      return DesignOutput.required().parse(await this.ask(designPrompt(input), input, ctx, spending, copy?.dir));
    }
    if (input.kind === 'revisao' && input.folder) {
      const { dir } = await prepare(input.folder, input.projectId, input.runId, input.repo);
      const text = await diff(input.folder, MAX_DIFF);
      const prompt = reviewPrompt(input, text ?? { files: (await changes(input.folder)).files.map((f) => f.path) });
      const { issues } = ReviewIssues.parse(await this.ask(prompt, input, ctx, spending, dir));
      return { approved: !issues.length, issues };
    }
    if (input.kind !== 'codigo' || input.agent !== 'dev1' || !input.folder) throw new NeedsHelp('Esta etapa ainda não usa o Claude');
    const { done, dir } = await prepare(input.folder, input.projectId, input.runId, input.repo);
    if (done) return { summary: done, changes: await changes(input.folder) };
    const allowed = input.task.paths.map(toRegExp);
    const output = WorkOutput.parse(await this.ask(codePrompt(input, allowed.map((r) => r.source)), input, ctx, spending, dir));
    ctx.signal.throwIfAborted();
    await commit(input.folder, { runId: input.runId, title: input.task.title, summary: output.summary, allowed, repo: input.repo });
    return { ...output, changes: await changes(input.folder) };
  }

  private async ask(prompt: Prompt, input: RunInput, ctx: RunContext, spending: { started: boolean }, dir?: string): Promise<unknown> {
    if (!input.budgetUsd)
      throw new NeedsHelp(
        `O limite de US$ ${config.projectBudgetUsd.toFixed(2)} deste projeto acabou. Para continuar, aumente PROJECT_BUDGET_USD em apps/server/.env, reinicie o app e responda aqui. Ou cancele o projeto`,
      );
    if (!input.attachments.length) return this.invoke(prompt, input, ctx, spending, dir);
    const refs = await mkdtemp(join(tmpdir(), prefix));
    try {
      for (const [index, file] of input.attachments.entries())
        await writeFile(join(refs, prompt.references[index]!), file.content, { mode: 0o400 });
      return await this.invoke(prompt, input, ctx, spending, dir, refs);
    } finally {
      await remove(refs);
    }
  }

  private async invoke(prompt: Prompt, input: RunInput, ctx: RunContext, spending: { started: boolean }, dir?: string, refs?: string) {
    const name = `escritorio-${input.runId}`;
    if (!config.agentCommand) await ready(name);
    ctx.signal.throwIfAborted();
    const [file, ...args] = config.agentCommand ?? ['docker', ...container(name, dir, prompt.tools !== 'arquivos', refs)];
    spending.started = true;
    const child = spawn(file!, args, {
      cwd: config.agentCommand ? dir : undefined,
      env: config.agentCommand && refs ? { ...process.env, REFERENCES_DIR: refs } : process.env,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const closed = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    closed.catch(() => undefined);
    let timedOut = false;
    const stop = () => {
      // Matar o cliente do Docker não para o container: é preciso pedir ao Docker.
      if (config.agentCommand) child.kill('SIGKILL');
      else void docker('docker', ['kill', name]).catch(() => child.kill('SIGKILL'));
    };
    const timer = setTimeout(() => {
      timedOut = true;
      stop();
    }, config.runTimeoutMs);
    ctx.signal.addEventListener('abort', stop, { once: true });
    if (ctx.signal.aborted) stop();

    let stderr = '';
    child.stderr.on('data', (d: Buffer) => (stderr = (stderr + d.toString()).slice(-2000)));
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify({ ...prompt, model: config.claudeModel, maxBudgetUsd: input.budgetUsd }));

    let result: Result | undefined;
    try {
      for await (const line of createInterface({ input: child.stdout })) {
        if (!line.trim()) continue;
        if (line.length > MAX_LINE) throw new Error('O agente mandou uma mensagem grande demais');
        const message = Message.parse(JSON.parse(line));
        if (message.type === 'result') {
          if (result) continue;
          result = message;
          if (message.costUsd !== null) await ctx.saveCost(message.costUsd);
        } else await ctx.emit(toEvent(message.tool, message.file));
      }
      const code = await closed;
      ctx.signal.throwIfAborted();
      if (timedOut) throw new Error('O agente passou do tempo limite');
      if (!result) throw new Error(`O agente parou sem responder (código ${code}). ${stderr.trim().slice(-500)}`);
    } finally {
      clearTimeout(timer);
      ctx.signal.removeEventListener('abort', stop);
      if (child.exitCode === null && child.signalCode === null) stop();
      await closed.catch(() => undefined);
    }
    if (result.ok) return result.output;
    if (result.reason === 'orcamento') throw new NeedsHelp(`Cheguei ao limite de US$ ${input.budgetUsd.toFixed(2)} desta etapa sem terminar`);
    throw new Error(result.message);
  }
}

function container(name: string, dir: string | undefined, readOnly: boolean, refs?: string): string[] {
  return [
    ...locked(name, '2g'), '--network', config.agentNetwork,
    ...(refs ? ['--mount', `type=bind,src=${refs},dst=/referencias,readonly`] : []),
    ...(dir ? ['--mount', `type=bind,src=${dir},dst=/trabalho${readOnly ? ',readonly' : ''}`] : []),
    '--env', 'ANTHROPIC_BASE_URL=http://repassador:8080', '--env', `TEMPO_LIMITE_MS=${config.runTimeoutMs}`,
    config.agentImage,
  ];
}

async function ready(name: string): Promise<void> {
  try {
    await docker('docker', ['image', 'inspect', config.agentImage]);
    const { stdout } = await docker('docker', ['network', 'inspect', '-f', '{{len .Containers}}', config.agentNetwork]);
    if (Number(stdout) < 1) throw new Error('repassador desligado');
  } catch {
    throw new NeedsHelp('Os agentes estão desligados. Rode pnpm agentes:ligar no terminal do projeto e responda aqui');
  }
  await removeContainer(name); // sobra de uma queda desta mesma execução
}

const SPEECH: Record<string, string> = { Write: 'Escrevendo', Edit: 'Editando', Read: 'Lendo', Glob: 'Procurando arquivos', Grep: 'Procurando no código' };
function toEvent(tool: string, file?: string) {
  const verb = SPEECH[tool] ?? 'Pensando';
  const name = file?.split('/').pop();
  const writes = tool === 'Write' || tool === 'Edit';
  return { state: writes ? ('digitando' as const) : ('lendo' as const), text: name ? `${verb} ${file}`.slice(0, 300) : verb, speech: (name ?? verb).slice(0, 60), file };
}

/** `src/**`, `*.html` ou o nome de uma pasta. */
export function toRegExp(pattern: string): RegExp {
  const clean = pattern.replace(/^\.\//, '').replace(/\/+$/, '');
  if (clean === '' || clean === '.') return /^.*$/;
  const body = clean
    .split(/(\*\*\/|\*\*|\*)/)
    .map((x) => (x === '**/' ? '(?:.*/)?' : x === '**' ? '.*' : x === '*' ? '[^/]*' : x.replace(/[.+?^${}()|[\]\\]/g, '\\$&')))
    .join('');
  return new RegExp(`^${body}(?:/.*)?$`);
}
