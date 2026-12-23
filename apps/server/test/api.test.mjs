import test, { before, after, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { EventsService } from '../dist/events.service.js';
import { startServer, testDb } from './helpers.mjs';

const PORT = 4099;
const API = `http://127.0.0.1:${PORT}`;
let db, server;
const post = (...args) => server.post(...args);

before(async () => {
  db = await testDb();
  server = await startServer(db.url, PORT, { SSE_PING_MS: '100' });
});
after(async () => { await server.stop(); await db.drop(); });
afterEach(async () => { await db.rows('DELETE FROM "Project"'); });

/** Lê o stream até `until` devolver true. */
async function read(id, until, lastId) {
  const stop = new AbortController();
  const res = await fetch(`${API}/projects/${id}/events`, { signal: AbortSignal.any([stop.signal, AbortSignal.timeout(15000)]), headers: lastId ? { 'last-event-id': String(lastId) } : {} });
  assert.equal(res.status, 200);
  const got = [];
  let buf = '';
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    buf += chunk;
    const parts = buf.split('\n\n');
    buf = parts.pop();
    for (const p of parts) {
      const data = /^data: (\{.*)$/m.exec(p)?.[1];
      if (data) got.push(JSON.parse(data));
      if (data && until(got)) { stop.abort(); return got; }
    }
  }
  return got;
}
/** O último evento antes de esperar a Jessica. */
const esperando = (g) => g.at(-1).event.state === 'aguardando';

test('o stream entrega tudo em ordem e retoma de onde parou, sem buraco nem repetição', async () => {
  const p = await (await post('/projects', { prompt: 'landing page' })).json();
  const parte1 = await read(p.id, (g) => g.length === 2);
  const parte2 = await read(p.id, esperando, parte1.at(-1).seq);
  const tudo = await read(p.id, esperando);
  assert.deepEqual([...parte1, ...parte2].map((e) => e.seq), tudo.map((e) => e.seq));
  assert.deepEqual(tudo.map((e) => e.seq), tudo.map((e) => e.seq).toSorted((a, b) => a - b));
  assert.ok(tudo.length > 2);
});

test('clique duplo não cria dois projetos', async () => {
  const h = { 'idempotency-key': randomUUID() };
  const [a, b] = await Promise.all([post('/projects', { prompt: 'x' }, h), post('/projects', { prompt: 'x' }, h)]);
  assert.equal((await a.json()).id, (await b.json()).id);
});

test('pedido vazio, id inválido e projeto inexistente são recusados', async () => {
  assert.equal((await post('/projects', { prompt: ' ' })).status, 400);
  assert.equal((await fetch(`${API}/projects/abc`)).status, 400);
  assert.equal((await fetch(`${API}/projects/${randomUUID()}/events`)).status, 404);
});

test('o ping não muda o ponto de retomada', async () => {
  const p = await (await post('/projects', { prompt: 'ping' })).json();
  const ultimo = (await read(p.id, esperando)).at(-1).seq;
  const stop = new AbortController();
  const res = await fetch(`${API}/projects/${p.id}/events`, { signal: stop.signal, headers: { 'last-event-id': String(ultimo) } });
  let texto = '';
  for await (const c of res.body.pipeThrough(new TextDecoderStream())) {
    texto += c;
    if (texto.split(': ping').length > 3) break;
  }
  stop.abort();
  const ids = [...texto.matchAll(/^id: (.*)$/gm)].map((m) => m[1]);
  assert.deepEqual(ids, []);
});

test('avisos que chegam fora de ordem não perdem evento', async () => {
  const projectId = randomUUID();
  const linhas = [];
  const linha = (n) => ({ seq: BigInt(n), projectId, at: new Date(), payload: { agent: 'pm', state: 'lendo', text: String(n) } });
  const db = { event: { findMany: async ({ where }) => linhas.filter((l) => l.seq > where.seq.gt) } };
  const s = new EventsService(db);
  const got = [];
  const sub = s.stream(projectId, 0).subscribe((e) => got.push(e.seq));
  await new Promise((r) => setTimeout(r, 20));
  linhas.push(linha(1), linha(2));
  s.notify(projectId);
  s.notify(projectId);
  await new Promise((r) => setTimeout(r, 20));
  sub.unsubscribe();
  assert.deepEqual(got, [1, 2]);
});

test('id em maiúsculas recebe os eventos ao vivo', async () => {
  const p = await (await post('/projects', { prompt: 'maiusculas' })).json();
  const a = (await server.until(p.id, (x) => x.approval)).approval;
  const antes = (await read(p.id, esperando)).length;
  const lendo = read(p.id.toUpperCase(), (g) => g.length > antes && esperando(g));
  await new Promise((r) => setTimeout(r, 200));
  await server.decide(a.id, { decision: 'ajustar', feedback: 'de novo' });
  assert.ok(esperando(await lendo));
});

test('chave de idempotência vazia é recusada', async () => {
  assert.equal((await post('/projects', { prompt: 'x' }, { 'idempotency-key': '' })).status, 400);
});
