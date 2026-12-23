// Sobe o servidor compilado contra o PostgreSQL de DATABASE_URL.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { Subject } from 'rxjs';
import { EventsService } from '../dist/events.service.js';

const PORT = 4099;
const API = `http://127.0.0.1:${PORT}`;
let server;

before(async () => {
  server = spawn('node', ['dist/main.js'], { env: { ...process.env, PORT, REPLAY_SPEED: '200', SSE_PING_MS: '100' }, stdio: ['ignore', 'ignore', 'inherit'] });
  for (let i = 0; i < 100; i++) {
    if (await fetch(API).then(() => true, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error('servidor não subiu');
});
after(() => server.kill());

const post = (path, body, headers = {}) =>
  fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body ?? {}) });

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
const cafeFinal = (g) => g.length > 20 && g.at(-1).event.agent === 'rev' && g.at(-1).event.state === 'cafe';

test('o stream entrega tudo em ordem e retoma de onde parou, sem buraco nem repetição', async () => {
  const p = await (await post('/projects', { prompt: 'landing page' })).json();
  assert.equal((await post(`/projects/${p.id}/replay`)).status, 202);
  const parte1 = await read(p.id, (g) => g.length === 5);
  const parte2 = await read(p.id, cafeFinal, parte1.at(-1).seq);
  const tudo = await read(p.id, cafeFinal);
  assert.deepEqual([...parte1, ...parte2].map((e) => e.seq), tudo.map((e) => e.seq));
  assert.deepEqual(tudo.map((e) => e.seq), tudo.map((e) => e.seq).toSorted((a, b) => a - b));
  assert.equal((await (await fetch(`${API}/projects/${p.id}`)).json()).stage, 'concluido');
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
  await post(`/projects/${p.id}/replay`);
  const ultimo = (await read(p.id, cafeFinal)).at(-1).seq;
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
  assert.ok(s.live instanceof Subject);
  const got = [];
  const sub = s.stream(projectId, 0).subscribe((e) => got.push(e.seq));
  await new Promise((r) => setTimeout(r, 20));
  linhas.push(linha(1), linha(2));
  const aviso = (n) => ({ seq: n, projectId, at: new Date().toISOString(), event: linha(n).payload });
  s.live.next(aviso(2));
  s.live.next(aviso(1));
  await new Promise((r) => setTimeout(r, 20));
  sub.unsubscribe();
  assert.deepEqual(got, [1, 2]);
});

test('id em maiúsculas recebe os eventos ao vivo', async () => {
  const p = await (await post('/projects', { prompt: 'maiusculas' })).json();
  const lendo = read(p.id.toUpperCase(), cafeFinal);
  await new Promise((r) => setTimeout(r, 200));
  await post(`/projects/${p.id}/replay`);
  assert.ok(cafeFinal(await lendo));
});

test('chave de idempotência vazia é recusada', async () => {
  assert.equal((await post('/projects', { prompt: 'x' }, { 'idempotency-key': '' })).status, 400);
});
