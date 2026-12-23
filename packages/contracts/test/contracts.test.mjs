import test from 'node:test';
import assert from 'node:assert/strict';
import { NewEvent, CreateProject, Plan, ReviewOutput } from '../dist/index.js';

test('entregando exige um destino diferente de quem entrega', () => {
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando' }).success, false);
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando', target: 'pm' }).success, false);
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando', target: 'design' }).success, true);
});
test('agente desconhecido e pedido vazio são recusados', () => {
  assert.equal(NewEvent.safeParse({ agent: 'estagiario', state: 'cafe' }).success, false);
  assert.equal(CreateProject.safeParse({ prompt: '   ' }).success, false);
});

const tarefa = (key, agent, ...paths) => ({ key, agent, title: key, acceptance: ['funciona'], paths });
const plano = (...tasks) => Plan.safeParse({ summary: 'x', tasks }).success;
test('plano recusa devs disputando a mesma pasta, key repetida e falta de dev', () => {
  assert.equal(plano(tarefa('a', 'dev1', 'web/**'), tarefa('b', 'dev2', 'api/**')), true);
  assert.equal(plano(tarefa('a', 'dev1', 'web/**'), tarefa('b', 'dev2', 'web/lib/x.ts')), false);
  assert.equal(plano(tarefa('a', 'dev1', 'web'), tarefa('b', 'dev2', 'website')), true);
  assert.equal(plano(tarefa('a', 'dev1', 'web'), tarefa('a', 'dev2', 'api')), false);
  assert.equal(plano(tarefa('a', 'design', 'web')), false);
});
test('revisão não pode aprovar apontando problema', () => {
  const issues = [{ file: 'a', problem: 'b', fix: 'c' }];
  assert.equal(ReviewOutput.safeParse({ approved: true, issues }).success, false);
  assert.equal(ReviewOutput.safeParse({ approved: false, issues: [] }).success, false);
});
