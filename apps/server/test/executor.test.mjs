// Dentro do mesmo processo: uma execução que perdeu o prazo não pode rodar em dobro.
import test from 'node:test';
import assert from 'node:assert/strict';
import { testDb, wait } from './helpers.mjs';

test('execução sem sinal é interrompida antes de ser reassumida', async () => {
  const db = await testDb();
  Object.assign(process.env, { ENGINE: 'fake', DATABASE_URL: db.url, LEASE_MS: '60000', POLL_MS: '30' });
  const { Db } = await import('../dist/db.js');
  const { EventsService } = await import('../dist/events.service.js');
  const { OrchestratorService } = await import('../dist/orchestrator/orchestrator.service.js');
  const { ExecutorService } = await import('../dist/orchestrator/executor.service.js');
  let ativas = 0, pico = 0, inicios = 0;
  const lento = {
    async run(_, { signal }) {
      inicios++;
      pico = Math.max(pico, ++ativas);
      try {
        for (let i = 0; i < 10; i++) {
          await wait(50);
          if (signal.aborted) { await wait(120); signal.throwIfAborted(); } // demora a parar, como um processo real
        }
        return { summary: 'x', tasks: [{ key: 'a', agent: 'dev1', title: 'a', acceptance: ['a'], paths: ['a'] }] };
      } finally { ativas--; }
    },
  };
  const prisma = new Db();
  const orq = new OrchestratorService(prisma, new EventsService(prisma));
  const exec = new ExecutorService(prisma, orq, { fake: { plano: lento } });
  exec.onApplicationBootstrap();
  try {
    const { id } = await orq.create({ prompt: 'x' });
    await wait(120);
    await db.rows(`UPDATE "Run" SET "heartbeatAt" = now() - interval '10 minutes'`);
    for (let i = 0; i < 60 && !(await orq.get(id)).approval; i++) await wait(50);
    assert.equal((await orq.get(id)).approval?.gate, 'plano');
    assert.equal(inicios, 2);
    assert.equal(pico, 1);
  } finally {
    await exec.onModuleDestroy();
    await exec.onApplicationShutdown();
    await db.drop();
  }
});
