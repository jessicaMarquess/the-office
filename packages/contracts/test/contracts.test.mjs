import test from 'node:test';
import assert from 'node:assert/strict';
import { NewEvent, CreateProject } from '../dist/index.js';

test('entregando exige um destino diferente de quem entrega', () => {
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando' }).success, false);
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando', target: 'pm' }).success, false);
  assert.equal(NewEvent.safeParse({ agent: 'pm', state: 'entregando', target: 'design' }).success, true);
});
test('agente desconhecido e pedido vazio são recusados', () => {
  assert.equal(NewEvent.safeParse({ agent: 'estagiario', state: 'cafe' }).success, false);
  assert.equal(CreateProject.safeParse({ prompt: '   ' }).success, false);
});
