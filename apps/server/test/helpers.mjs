// Cada arquivo de teste usa um banco próprio, apagado no fim: nada encosta no banco do dia a dia.
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import pg from 'pg';

const base = new URL(process.env.DATABASE_URL ?? 'postgresql://office:office@127.0.0.1:5433/office');
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function testDb() {
  const name = 'teste_' + randomUUID().replaceAll('-', '');
  const admin = new pg.Client({ connectionString: base.href });
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(base.href);
  url.pathname = '/' + name;
  const db = new pg.Client({ connectionString: url.href });
  await db.connect();
  const dir = new URL('../prisma/migrations/', import.meta.url);
  for (const m of readdirSync(dir).filter((f) => /^\d/.test(f)).sort()) await db.query(readFileSync(new URL(`${m}/migration.sql`, dir), 'utf8'));
  return {
    url: url.href,
    rows: async (sql, args) => (await db.query(sql, args)).rows,
    async drop() {
      await db.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

export async function startServer(url, port, env = {}) {
  const proc = spawn('node', ['dist/main.js'], {
    // ENGINE fixo: sem isto, um .env com claude faria os testes gastarem de verdade.
    env: { ...process.env, ENGINE: 'fake', DATABASE_URL: url, PORT: port, FAKE_STEP_MS: '15', POLL_MS: '40', LEASE_MS: '400', FAKE_SCRIPT: '{}', ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  const api = `http://127.0.0.1:${port}`;
  const exited = new Promise((r) => proc.once('exit', r));
  for (let i = 0; !(await fetch(api).then(() => true, () => false)); i++) {
    if (i > 100) throw new Error('servidor não subiu');
    await wait(100);
  }
  const post = (path, body, headers = {}) =>
    fetch(api + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) });
  const get = async (id) => (await fetch(`${api}/projects/${id}`)).json();
  return {
    api, post, get,
    create: async (prompt = 'teste') => (await post('/projects', { prompt })).json(),
    decide: (id, body) => post(`/approvals/${id}/decision`, body),
    async until(id, ok, what = 'condição') {
      for (let i = 0; i < 200; i++) {
        const p = await get(id);
        if (ok(p)) return p;
        await wait(50);
      }
      throw new Error(`não chegou em: ${what} ${JSON.stringify(await get(id))}`);
    },
    async stop(signal = 'SIGTERM') {
      proc.kill(signal);
      await exited;
    },
  };
}
export const gate = (g) => (p) => p.approval?.gate === g;
