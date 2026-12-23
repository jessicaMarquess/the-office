import test, { after, before, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { gate, startServer, testDb, wait } from './helpers.mjs';

const PORT = 4098;
let db, s;
before(async () => { db = await testDb(); });
after(async () => { await s?.stop(); await db?.drop(); });
afterEach(async () => { await s?.stop('SIGKILL'); s = undefined; await db.rows('DELETE FROM "Project"'); });

const OK = { decision: 'aprovado' };
const runs = (id) => db.rows('SELECT r.kind, r.round, r.status, r.attempt, t.key FROM "Run" r JOIN "Task" t ON t.id = r."taskId" WHERE r."projectId" = $1 ORDER BY r."createdAt"', [id]);
const conta = async (id, kind, key) => (await runs(id)).filter((r) => r.kind === kind && (!key || r.key === key)).length;
const aprovaPlano = async (id) => assert.equal((await s.decide((await s.until(id, gate('plano'), 'plano')).approval.id, OK)).status, 200);

test('nada roda depois do plano sem aprovação', async () => {
  s = await startServer(db.url, PORT);
  const { id } = await s.create();
  const p = await s.until(id, gate('plano'), 'plano');
  assert.equal(p.status, 'aguardando');
  assert.equal(p.approval.plan.tasks.length, 3);
  await wait(400);
  assert.deepEqual((await runs(id)).map((r) => r.kind), ['plano']);
});

test('ajuste refaz o plano; repetir a decisão não muda nada e trocar de ideia dá 409', async () => {
  s = await startServer(db.url, PORT);
  const { id } = await s.create();
  const a = (await s.until(id, gate('plano'))).approval;
  const pedido = { decision: 'ajustar', feedback: 'mais simples' };
  const [r1, r2] = await Promise.all([s.decide(a.id, pedido), s.decide(a.id, pedido)]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  assert.equal((await s.decide(a.id, OK)).status, 409);
  const p = await s.until(id, (x) => x.approval && x.approval.id !== a.id, 'plano novo');
  assert.match(p.approval.summary, /mais simples/);
  assert.equal(await conta(id, 'plano'), 2);
});

test('do pedido à entrega, com uma correção na revisão', async () => {
  s = await startServer(db.url, PORT, { FAKE_SCRIPT: '{"revisao:api":[false]}' });
  const { id } = await s.create();
  await aprovaPlano(id);
  const p = await s.until(id, gate('merge'), 'merge');
  assert.equal(p.stage, 'entrega');
  assert.equal(await conta(id, 'entrega'), 0);
  assert.equal((await s.decide(p.approval.id, OK)).status, 200);
  assert.equal((await s.until(id, (x) => x.status === 'concluido', 'fim')).stage, 'concluido');
  assert.equal(await conta(id, 'codigo', 'telas'), 1);
  assert.equal(await conta(id, 'codigo', 'api'), 2);
  assert.ok((await runs(id)).every((r) => r.status === 'concluida' && r.attempt === 1));
});

test('na terceira tentativa sem passar, para e pede ajuda; com a resposta, continua', async () => {
  s = await startServer(db.url, PORT, { FAKE_SCRIPT: '{"testes:telas":[false,false,false]}' });
  const { id } = await s.create();
  await aprovaPlano(id);
  const p = await s.until(id, gate('ajuda'), 'ajuda');
  await wait(300);
  assert.equal(await conta(id, 'codigo', 'telas'), 3);
  assert.equal((await s.decide(p.approval.id, OK)).status, 400);
  assert.equal((await s.decide(p.approval.id, { decision: 'ajustar', feedback: 'use um link' })).status, 200);
  await s.until(id, gate('merge'), 'merge');
  assert.equal(await conta(id, 'codigo', 'telas'), 4);
});

test('no merge, o ajuste vai para quem a Jessica escolher', async () => {
  s = await startServer(db.url, PORT);
  const { id } = await s.create();
  await aprovaPlano(id);
  const a = (await s.until(id, gate('merge'))).approval;
  assert.equal((await s.decide(a.id, { decision: 'ajustar', feedback: 'botão maior' })).status, 400);
  assert.equal((await s.decide(a.id, { decision: 'ajustar', feedback: 'botão maior', agent: 'dev1' })).status, 200);
  await s.until(id, (x) => x.approval?.gate === 'merge' && x.approval.id !== a.id, 'novo merge');
  assert.equal(await conta(id, 'codigo', 'telas'), 2);
  assert.equal(await conta(id, 'codigo', 'api'), 1);
});

test('servidor morto no meio não perde nem repete etapa', async () => {
  s = await startServer(db.url, PORT, { FAKE_STEP_MS: '150' });
  const { id } = await s.create();
  await aprovaPlano(id);
  for (let i = 0; i < 4; i++) {
    await wait(350);
    await s.stop(i % 2 ? 'SIGTERM' : 'SIGKILL');
    s = await startServer(db.url, PORT, { FAKE_STEP_MS: '150' });
  }
  const p = await s.until(id, gate('merge'), 'merge');
  await s.decide(p.approval.id, OK);
  await s.until(id, (x) => x.status === 'concluido', 'fim');
  const lista = await runs(id);
  assert.ok(lista.some((r) => r.attempt > 1), 'nenhuma execução foi interrompida');
  assert.deepEqual(lista.map((r) => `${r.kind}:${r.key}`).sort(), [
    'codigo:api', 'codigo:telas', 'design:layout', 'entrega:_plano', 'plano:_plano', 'revisao:api', 'revisao:telas', 'testes:api', 'testes:telas',
  ]);
  assert.ok(lista.every((r) => r.status === 'concluida'));
});

test('pausar termina a etapa atual e não começa outra; continuar retoma', async () => {
  s = await startServer(db.url, PORT, { FAKE_STEP_MS: '80' });
  const { id } = await s.create();
  await aprovaPlano(id);
  assert.equal((await s.post(`/projects/${id}/pause`)).status, 200);
  assert.equal((await (await s.post(`/projects/${id}/pause`)).json()).paused, true);
  await wait(300);
  const antes = (await runs(id)).map((r) => r.status);
  assert.ok(!antes.includes('executando'));
  await wait(300);
  assert.deepEqual((await runs(id)).map((r) => r.status), antes);
  await s.post(`/projects/${id}/resume`);
  await s.until(id, gate('merge'), 'merge');
});

test('cancelar interrompe na hora, pode repetir e libera um projeto novo', async () => {
  s = await startServer(db.url, PORT, { FAKE_STEP_MS: '60000' });
  const { id } = await s.create();
  await wait(200);
  assert.equal((await s.post('/projects', { prompt: 'outro' })).status, 409);
  assert.equal((await (await s.post(`/projects/${id}/cancel`)).json()).status, 'cancelado');
  assert.equal((await s.post(`/projects/${id}/cancel`)).status, 200);
  assert.deepEqual((await runs(id)).map((r) => r.status), ['cancelada']);
  assert.equal((await s.post(`/projects/${id}/resume`)).status, 409);
  assert.equal((await s.post('/projects', { prompt: 'outro' })).status, 201);
});

test('repetir o ajuste do merge trocando de dev dá 409', async () => {
  s = await startServer(db.url, PORT);
  const { id } = await s.create();
  await aprovaPlano(id);
  const a = (await s.until(id, gate('merge'))).approval;
  const pedido = { decision: 'ajustar', feedback: 'botão maior', agent: 'dev1' };
  assert.equal((await s.decide(a.id, pedido)).status, 200);
  assert.equal((await s.decide(a.id, pedido)).status, 200);
  assert.equal((await s.decide(a.id, { ...pedido, agent: 'dev2' })).status, 409);
});

test('problema de revisão com texto longo continua sendo reprovação, com o texto inteiro para a dev', async () => {
  s = await startServer(db.url, PORT, { FAKE_SCRIPT: '{"revisao:api":[false]}', FAKE_PROBLEM: 'x'.repeat(500) });
  const { id } = await s.create();
  await aprovaPlano(id);
  await s.until(id, gate('merge'), 'merge');
  assert.equal(await conta(id, 'codigo', 'api'), 2);
  const [t] = await db.rows('SELECT feedback FROM "Task" WHERE "projectId" = $1 AND key = \'api\'', [id]);
  assert.ok(t.feedback.includes('x'.repeat(500)));
});

test('pausar e continuar avisam as outras abas, uma vez por mudança', async () => {
  s = await startServer(db.url, PORT);
  const { id } = await s.create();
  await s.until(id, gate('plano'));
  for (const acao of ['pause', 'pause', 'resume', 'resume']) await s.post(`/projects/${id}/${acao}`);
  const avisos = await db.rows(`SELECT payload->>'notice' AS n FROM "Event" WHERE "projectId" = $1 AND payload ? 'notice' ORDER BY seq`, [id]);
  assert.deepEqual(avisos.map((a) => a.n), ['pausado', 'retomado']);
});
