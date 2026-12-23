import { existsSync } from 'node:fs';

if (existsSync('.env')) process.loadEnvFile('.env');

export const config = {
  databaseUrl: process.env.DATABASE_URL ?? 'postgresql://office:office@127.0.0.1:5433/office',
  port: Number(process.env.PORT ?? 4000),
  webOrigins: (process.env.WEB_ORIGINS ?? 'http://127.0.0.1:3000,http://localhost:3000').split(','),
  pingMs: Number(process.env.SSE_PING_MS ?? 15_000),
  replaySpeed: Number(process.env.REPLAY_SPEED ?? 1),
};
