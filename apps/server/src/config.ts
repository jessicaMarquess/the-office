import { existsSync, realpathSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Engine } from '@office/contracts';

if (existsSync('.env')) process.loadEnvFile('.env');

export const office = realpathSync(fileURLToPath(new URL('../../..', import.meta.url)));

/** Os projetos entregues nunca ficam dentro do escritório, nem por um link. */
function outsideOffice(path: string): string {
  const real = (p: string): string => (existsSync(p) ? realpathSync(p) : join(real(dirname(p)), basename(p)));
  const target = real(resolve(path));
  const inside = relative(office, target);
  if (inside !== '..' && !inside.startsWith('../')) throw new Error(`ENTREGAS_DIR precisa ficar fora de ${office}`);
  return target;
}

const n = (name: string, fallback: number) => Number(process.env[name] ?? fallback);

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://office:office@127.0.0.1:5433/office',
  port: n('PORT', 4000),
  webOrigins: (process.env.WEB_ORIGINS ?? 'http://127.0.0.1:3000,http://localhost:3000').split(','),
  pingMs: n('SSE_PING_MS', 15_000),
  /** Execuções ao mesmo tempo. */
  maxRuns: n('MAX_RUNS', 3),
  /** Sem sinal por este tempo, a execução volta para a fila. */
  leaseMs: n('LEASE_MS', 15_000),
  pollMs: n('POLL_MS', 500),
  /** Voltas de correção antes de chamar a Jessica. */
  maxTries: n('MAX_TRIES', 3),
  /** Vale para projetos novos; cada projeto guarda o seu. */
  engine: Engine.parse(process.env.ENGINE ?? 'fake'),
  deliveriesDir: outsideOffice(process.env.ENTREGAS_DIR || join(dirname(office), 'jesgas-entregas')),
  /** Onde ficam os projetos que já existem. */
  projectsDir: realpathSync(process.env.PROJETOS_DIR || dirname(office)),
  projectBudgetUsd: n('PROJECT_BUDGET_USD', 2),
  runBudgetUsd: n('RUN_BUDGET_USD', 0.75),
  runTimeoutMs: n('RUN_TIMEOUT_MS', 600_000),
  claudeModel: process.env.CLAUDE_MODEL ?? 'claude-sonnet-5-6',
  agentImage: process.env.AGENT_IMAGE ?? 'office-agent-claude:local',
  agentNetwork: process.env.AGENT_NETWORK ?? 'office-agentes',
  /** Só para testes: roda este comando no lugar do container. */
  agentCommand: JSON.parse(process.env.AGENT_COMMAND ?? 'null') as string[] | null,
  /** Só para testes: roda os passos do Waldisney com este comando no lugar do container. */
  testCommand: JSON.parse(process.env.TEST_COMMAND ?? 'null') as string[] | null,
  /** Limite de cada passo do Waldisney. */
  testTimeoutMs: n('TEST_TIMEOUT_MS', 300_000),
  fakeStepMs: n('FAKE_STEP_MS', 3500),
  /** Resultado por rodada, ex.: {"revisao:api":[false]} reprova só a primeira. */
  fakeScript: JSON.parse(process.env.FAKE_SCRIPT ?? '{"revisao:api":[false]}') as Record<string, boolean[]>,
};
