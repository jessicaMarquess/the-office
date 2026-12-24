import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Check } from '@office/contracts';
import { z } from 'zod';
import { config } from '../config.js';
import { clearTests, testCopy } from '../workspace.js';
import { clearContainers, docker } from './docker.js';
import { NeedsHelp } from './errors.js';
import type { AgentRunner, RunContext, RunInput } from './runner.js';
import { type Command, type Outcome, reason, runStep } from './sandbox.js';

const SCRIPTS = ['lint', 'typecheck', 'check', 'test', 'build'];
/** Projeto Node novo precisa entregar estes. */
const REQUIRED = ['typecheck', 'test', 'build'];
const INSTALL = 'dependências';
/** Só isto chega ao container com internet. Nada de `.npmrc` nem `.pnpmfile.cjs`, que mandam no instalador. */
const MANIFEST = /(^|\/)package\.json$|^(package-lock\.json|pnpm-lock\.yaml|pnpm-workspace\.yaml)$/;
const Package = z.object({ scripts: z.record(z.string(), z.string()).catch({}) });

type Copy = Awaited<ReturnType<typeof testCopy>>;
type Plan = { steps: Command[]; reason?: string };

/** O Waldisney: roda o que o projeto já tem, sem IA e sem gasto, em containers descartáveis. */
export class TestRunner implements AgentRunner {
  async start(): Promise<void> {
    if (config.engine !== 'claude') return;
    if (!config.testCommand) await clearContainers();
    await clearTests();
  }

  async run(input: RunInput, ctx: RunContext): Promise<unknown> {
    if (!input.folder) throw new Error('Projeto sem pasta');
    if (!config.testCommand)
      await docker('docker', ['image', 'inspect', config.agentImage]).catch(() => {
        throw new NeedsHelp('Os agentes estão desligados. Rode pnpm agentes:ligar no terminal do projeto e responda aqui');
      });
    await clearTests(input.runId);
    try {
      return await this.check(input, input.folder, ctx);
    } finally {
      await clearTests(input.runId);
    }
  }

  private async check(input: RunInput, folder: string, ctx: RunContext) {
    const checks: Check[] = [];
    const add = (name: string, status: Check['status'], detail?: string, failure?: string) => checks.push({ name, status, detail: detail?.slice(0, 300), failure });
    const now = await testCopy(folder, input.runId, 'atual');
    const plan = await planFor(now, !input.repo);
    const missing = !input.repo && (input.packages.length || now.files.includes('package.json')) ? REQUIRED.filter((name) => !plan.steps.some((s) => s.name === name)) : [];
    if (missing.length) {
      const text = now.files.includes('package.json') ? `Falta no package.json da raiz: ${missing.join(', ')}` : 'Falta o package.json na raiz';
      const failure = fingerprint('base', text);
      add('base do projeto', 'falhou', text, failure);
      if (!input.accepted.includes(failure)) return { ok: false, summary: `A base do projeto está incompleta. ${text}`, checks };
    }
    if (!plan.steps.length) add('testes', 'nao-verificado', plan.reason);
    const before = new Baseline(folder, input, ctx);

    for (const [i, step] of plan.steps.entries()) {
      await ctx.emit({ state: 'testando', text: step.install ? 'Instalando as dependências' : `Rodando: ${step.name}`, speech: step.name });
      const { ok, output } = await installOrRun(now, step, input.runId, ctx.signal);
      if (ok) {
        if (!step.install) add(step.name, 'passou');
        continue;
      }
      const last = reason(output);
      const failure = fingerprint(step.name, output);
      const accepted = input.accepted.includes(failure);
      const past = accepted ? 'passava' : await before.compare(step);
      const known = past === 'falhava';
      if (!known && !accepted) {
        add(step.name, 'falhou', past === 'sem-comparacao' ? `${last} (não deu para comparar com o commit de partida)` : last, failure);
        for (const next of plan.steps.slice(i + 1)) add(next.name, 'nao-verificado', `Não rodou: parou em ${step.name}`);
        return { ok: false, summary: `${step.name} não passou. Fim da saída, só para consulta:\n${output.slice(-1500)}`, checks };
      }
      if (step.install) {
        add(step.name, known ? 'nao-verificado' : 'falhou', `Não deu para instalar, então nada foi testado. ${last}`, failure);
        break;
      }
      add(step.name, known ? 'ja-falhava' : 'falhou', last, failure);
    }
    return { ok: true, summary: checks.map((c) => `${c.name}: ${c.status}`).join(', '), checks };
  }
}

/** Números mudam a cada vez, como duração e linha. Nome de teste e mensagem não. */
const fingerprint = (name: string, output: string) => createHash('sha256').update(`${name}\n${output.replace(/\d+/g, '')}`).digest('hex');

/** O commit de partida, montado só se alguma coisa falhar. */
class Baseline {
  private ready?: Promise<{ copy: Copy; plan: Plan }>;
  private readonly folder: string;
  private readonly input: RunInput;
  private readonly ctx: RunContext;
  private installed?: Outcome;

  constructor(folder: string, input: RunInput, ctx: RunContext) {
    this.folder = folder;
    this.input = input;
    this.ctx = ctx;
  }

  /** O mesmo passo já falhava antes? Passo que não existia lá é novo: a falha é da mudança. */
  async compare(step: Command): Promise<'passava' | 'falhava' | 'sem-comparacao'> {
    if (!this.input.repo) return 'passava';
    this.ready ??= testCopy(this.folder, this.input.runId, 'base').then(async (copy) => ({ copy, plan: await planFor(copy, false) }));
    const { copy, plan } = await this.ready;
    const same = plan.steps.find((s) => s.name === step.name);
    if (!same) return 'passava';
    await this.ctx.emit({ state: 'testando', text: `Conferindo se já falhava antes: ${step.name}`, speech: 'Isso já era assim?' });
    const install = plan.steps.find((s) => s.install);
    if (install) this.installed ??= await installOrRun(copy, install, this.input.runId, this.ctx.signal);
    if (step.install) return this.installed?.ok ? 'passava' : 'falhava';
    if (this.installed && !this.installed.ok) return 'sem-comparacao';
    return (await installOrRun(copy, same, this.input.runId, this.ctx.signal)).ok ? 'passava' : 'falhava';
  }
}

async function planFor(copy: Copy, isNew: boolean): Promise<Plan> {
  const page: Command = { name: 'página', install: false, args: ['node', '/app/src/page.ts'] };
  const manifests = copy.files.filter((f) => MANIFEST.test(f));
  await copy.write(manifests);
  if (!manifests.includes('package.json')) {
    if (!isNew && !copy.files.includes('index.html')) return { steps: [], reason: 'Só sei testar projeto com package.json ou index.html na raiz' };
    await copy.write();
    return { steps: [page] };
  }
  const parsed = await readFile(join(copy.dir, 'package.json'), 'utf8').then((text) => Package.parse(JSON.parse(text))).catch(() => null);
  // Arquivo inválido: a instalação falha e mostra o motivo.
  const scripts = parsed?.scripts ?? {};
  const found = SCRIPTS.filter((name) => scripts[name] && !/no test specified/.test(scripts[name]));
  if (parsed && !found.length) return { steps: [], reason: `O package.json não tem nenhum destes scripts: ${SCRIPTS.join(', ')}` };
  const pnpm = manifests.includes('pnpm-lock.yaml');
  if (!pnpm && !manifests.includes('package-lock.json')) return { steps: [], reason: 'Falta o package-lock.json ou o pnpm-lock.yaml no Git. Faça o commit dele para eu conseguir testar' };
  const install = pnpm
    ? ['pnpm', 'install', '--frozen-lockfile', '--ignore-scripts', '--ignore-pnpmfile', '--store-dir', '/pacotes/pnpm']
    : ['npm', 'ci', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', '/pacotes/npm'];
  return {
    steps: [
      { name: INSTALL, install: true, args: install },
      ...found.map((name) => ({ name, install: false, args: [pnpm ? 'pnpm' : 'npm', 'run', name] })),
    ],
  };
}

/** O código do projeto só entra na pasta depois da instalação. */
async function installOrRun(copy: Copy, step: Command, runId: string, signal: AbortSignal): Promise<Outcome> {
  const result = await runStep(copy.dir, step, runId, signal);
  if (result.ok && step.install) await copy.write();
  return result;
}
