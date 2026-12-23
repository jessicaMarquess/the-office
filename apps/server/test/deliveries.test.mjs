// Do pedido aos arquivos, com ENGINE=claude e um agente de mentira no lugar do container.
import test, { after, before, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gate, startServer, testDb, wait } from './helpers.mjs';

const PORT = 4096;
const OK = { decision: 'aprovado' };
let db, s, dir;
before(async () => { db = await testDb(); });
after(async () => { await db?.drop(); });
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'entregas-')); });
afterEach(async () => { await s?.stop('SIGKILL'); s = undefined; await db.rows('DELETE FROM "Project"'); rmSync(dir, { recursive: true, force: true }); });

const liga = async (modo = {}, env = {}) => {
  s = await startServer(db.url, PORT, {
    ENGINE: 'claude', ENTREGAS_DIR: dir, DIARIO: join(dir, 'diario.jsonl'), MODO: JSON.stringify(modo),
    AGENT_COMMAND: JSON.stringify(['node', fileURLToPath(new URL('fake-agent.mjs', import.meta.url))]), ...env,
  });
};
const chamadas = () => (existsSync(join(dir, 'diario.jsonl')) ? readFileSync(join(dir, 'diario.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const git = (pasta, ...a) => execFileSync('git', ['-C', join(dir, pasta), ...a], { encoding: 'utf8' }).trim();
const aprovaPlano = async (id) => assert.equal((await s.decide((await s.until(id, gate('plano'), 'plano')).approval.id, OK)).status, 200);
const erros = async (id) => (await db.rows('SELECT error FROM "Run" WHERE "projectId" = $1 AND error IS NOT NULL', [id])).map((r) => r.error).join('\n');

test('os arquivos só chegam à main depois do merge aprovado, e o gasto aparece', async () => {
  await liga();
  const { id } = await s.create();
  assert.equal((await s.until(id, gate('plano'))).folder, null);
  await aprovaPlano(id);
  const p = await s.until(id, gate('merge'), 'merge');
  assert.match(p.approval.summary, /simulados/);
  assert.equal(p.folder, join(dir, '.trabalho/landing-teste/dev1'));
  assert.ok(existsSync(join(p.folder, 'index.html')));
  assert.ok(!existsSync(join(p.folder, '.git')));
  assert.ok(!existsSync(join(dir, 'landing-teste/index.html')));
  await s.decide(p.approval.id, OK);
  const fim = await s.until(id, (x) => x.status === 'concluido', 'fim');
  assert.equal(fim.folder, join(dir, 'landing-teste'));
  assert.equal(readFileSync(join(fim.folder, 'index.html'), 'utf8'), '<h1>Olá</h1>\n');
  assert.equal(git('landing-teste', 'status', '--porcelain'), '');
  assert.equal(git('landing-teste', 'rev-list', '--count', 'main'), '3');
  assert.ok(Math.abs(fim.spentUsd - 0.3) < 1e-6);
  const textos = await db.rows(`SELECT payload->>'text' AS t FROM "Event" WHERE "projectId" = $1`, [id]);
  assert.ok(textos.some((e) => /Testes passaram.*\(simulado\)/.test(e.t)));
});

test('ajuste continua de onde parou e vira outro commit', async () => {
  await liga();
  const { id } = await s.create();
  await aprovaPlano(id);
  const a = (await s.until(id, gate('merge'))).approval;
  await s.decide(a.id, { decision: 'ajustar', feedback: 'mais', agent: 'dev1' });
  const p = await s.until(id, (x) => x.approval?.gate === 'merge' && x.approval.id !== a.id, 'novo merge');
  assert.equal(readFileSync(join(p.folder, 'index.html'), 'utf8'), '<h1>Olá</h1>\n<h1>Olá</h1>\n');
  assert.equal(git('landing-teste', 'rev-list', '--count', 'creusa'), '3');
});

test('queda no meio não duplica commit e conta a reserva inteira', async () => {
  await liga({ demora: 1500 });
  const { id } = await s.create();
  await aprovaPlano(id);
  for (let i = 0; i < 100 && chamadas().length < 2; i++) await wait(30);
  await wait(200);
  await s.stop('SIGKILL');
  await liga();
  const p = await s.until(id, gate('merge'), 'merge');
  assert.equal(git('landing-teste', 'rev-list', '--count', 'creusa'), '2');
  assert.equal(readFileSync(join(p.folder, 'index.html'), 'utf8'), '<h1>Olá</h1>\n');
  assert.ok(Math.abs(p.spentUsd - (0.1 + 0.75 + 0.2)) < 1e-6, String(p.spentUsd));
});

test('limite da etapa pede ajuda sem repetir; sem saldo no projeto nem começa', async () => {
  await liga({ orcamento: true }, { PROJECT_BUDGET_USD: '0.87' });
  const { id } = await s.create();
  await aprovaPlano(id);
  const p = await s.until(id, gate('ajuda'), 'ajuda');
  assert.match(p.approval.summary, /limite de US\$ 0\.75/);
  assert.equal(chamadas().length, 2);
  await s.decide(p.approval.id, { decision: 'ajustar', feedback: 'tenta' });
  const q = await s.until(id, (x) => x.approval && x.approval.id !== p.approval.id, 'ajuda de novo');
  assert.match(q.approval.summary, /PROJECT_BUDGET_USD/);
  assert.equal(chamadas().length, 2);
});

test('a última execução só recebe o que resta', async () => {
  await liga({}, { PROJECT_BUDGET_USD: '0.5' });
  const { id } = await s.create();
  await aprovaPlano(id);
  await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(chamadas().map((c) => c.budget), [0.5, 0.4]);
});

test('arquivo fora do combinado e .git plantado são recusados', async () => {
  for (const [modo, motivo] of [[{ fora: true }, /fora\.txt/], [{ git: true }, /não permitido: css\/\.git/]]) {
    await liga(modo);
    const { id } = await s.create();
    await aprovaPlano(id);
    await s.until(id, gate('ajuda'), 'ajuda');
    assert.match(await erros(id), motivo);
    assert.equal(git((await db.rows('SELECT folder FROM "Project" WHERE id = $1', [id]))[0].folder, 'rev-list', '--count', 'creusa'), '1');
    await s.stop('SIGKILL');
    await db.rows('DELETE FROM "Project"');
  }
});

test('plano com tarefa de quem ainda finge é recusado', async () => {
  await liga({ dev2: true });
  const { id } = await s.create();
  await s.until(id, gate('ajuda'), 'ajuda');
  assert.match(await erros(id), /dev1/);
});

test('pasta que já existe não é tocada', async () => {
  mkdirSync(join(dir, 'landing-teste'));
  writeFileSync(join(dir, 'landing-teste/meu.txt'), 'meu');
  await liga();
  const { id } = await s.create();
  await aprovaPlano(id);
  await s.decide((await s.until(id, gate('merge'))).approval.id, OK);
  assert.equal((await s.until(id, (x) => x.status === 'concluido', 'fim')).folder, join(dir, 'landing-teste-2'));
  assert.equal(readFileSync(join(dir, 'landing-teste/meu.txt'), 'utf8'), 'meu');
});

test('mudança da Jessica na pasta entregue não é sobrescrita', async () => {
  await liga();
  const { id } = await s.create();
  await aprovaPlano(id);
  const p = await s.until(id, gate('merge'));
  writeFileSync(join(dir, 'landing-teste/index.html'), 'meu');
  await s.decide(p.approval.id, OK);
  await s.until(id, gate('ajuda'), 'ajuda');
  assert.equal(readFileSync(join(dir, 'landing-teste/index.html'), 'utf8'), 'meu');
});

test('cancelar encerra o agente', async () => {
  await liga({ demora: 60000 });
  const { id } = await s.create();
  await aprovaPlano(id);
  for (let i = 0; i < 100 && chamadas().length < 2; i++) await wait(30);
  await s.post(`/projects/${id}/cancel`);
  const { pid } = chamadas()[1];
  const vivo = () => { try { process.kill(pid, 0); return true; } catch { return false; } };
  for (let i = 0; i < 60 && vivo(); i++) await wait(50);
  assert.equal(vivo(), false);
});

test('revisão: entrega fora da main é recusada', async () => {
  await liga();
  const { id } = await s.create();
  await aprovaPlano(id);
  const p = await s.until(id, gate('merge'), 'merge');
  git('landing-teste', 'checkout', '-q', '-b', 'outra');
  await s.decide(p.approval.id, OK);
  const q = await s.until(id, (x) => x.approval?.gate === 'ajuda' || x.status === 'concluido', 'ajuda');
  assert.equal(q.approval?.gate, 'ajuda');
  assert.equal(git('landing-teste', 'rev-list', '--count', 'outra'), '1');
});

test('revisão: entregas nunca ficam dentro do escritório, nem por link', () => {
  const escritorio = fileURLToPath(new URL('../../..', import.meta.url));
  symlinkSync(escritorio, join(dir, 'link'));
  const tenta = (alvo) => {
    try {
      return execFileSync('node', ['-e', 'import("./dist/config.js").then((m) => console.log(m.config.deliveriesDir))'], {
        cwd: join(escritorio, 'apps/server'), env: { ...process.env, ENTREGAS_DIR: alvo }, encoding: 'utf8', stdio: 'pipe',
      }).trim();
    } catch { return 'recusou'; }
  };
  for (const alvo of [escritorio, join(escritorio, 'novas/entregas'), join(dir, 'link/x'), 'relativa']) assert.equal(tenta(alvo), 'recusou', alvo);
  assert.equal(tenta(join(dir, 'ok')), join(dir, 'ok'));
});

test('revisão: agentes desligados não contam gasto', async () => {
  await liga({}, { AGENT_COMMAND: 'null', AGENT_IMAGE: 'office-nao-existe:x' });
  const { id } = await s.create();
  assert.equal((await s.until(id, gate('ajuda'), 'ajuda')).spentUsd, 0);
});

test('revisão: trabalho já gravado é aproveitado mesmo sem saldo', async () => {
  await liga();
  const { id } = await s.create();
  await aprovaPlano(id);
  await s.until(id, gate('merge'), 'merge');
  await s.stop('SIGKILL');
  // Como se o servidor tivesse caído logo depois do commit da Creusa.
  await db.rows(`DELETE FROM "Approval" WHERE gate = 'merge'`);
  await db.rows(`DELETE FROM "Run" WHERE kind IN ('testes', 'revisao')`);
  await db.rows(`UPDATE "Run" SET status = 'executando', "costMicros" = 0, "reservedMicros" = 1950000, "heartbeatAt" = now() - interval '1 day' WHERE kind = 'codigo'`);
  await db.rows(`UPDATE "Project" SET status = 'rodando'`);
  await liga();
  const p = await s.until(id, (x) => x.approval, 'merge de novo');
  assert.equal(p.approval.gate, 'merge');
  assert.equal(chamadas().length, 2);
});

test('revisão: arquivo ignorado pelo Git também é entregue', async () => {
  await liga({ ignora: true });
  const { id } = await s.create();
  await aprovaPlano(id);
  await s.until(id, gate('merge'), 'merge');
  assert.match(git('landing-teste', 'ls-tree', '-r', '--name-only', 'creusa'), /css\/extra\.css/);
});
