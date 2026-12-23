import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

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
  fakeStepMs: n('FAKE_STEP_MS', 3500),
  /** Resultado por rodada, ex.: {"revisao:api":[false]} reprova só a primeira. */
  fakeScript: JSON.parse(process.env.FAKE_SCRIPT ?? '{"revisao:api":[false]}') as Record<string, boolean[]>,
};
