import test from 'node:test';
import assert from 'node:assert/strict';
import { PlanTask } from '../dist/index.js';

test('plano só aceita caminhos dentro do projeto', () => {
  const ok = (path) => PlanTask.safeParse({ key: 'a', agent: 'dev1', title: 'a', acceptance: ['a'], paths: [path] }).success;
  for (const p of ['index.html', 'src/**', '.office/design/**', '*.html']) assert.ok(ok(p), p);
  for (const p of ['/etc/passwd', '../x', 'a/../../b', '~/x', 'C:/x', 'a\\b', '.git/hooks', 'a/.GIT/x']) assert.ok(!ok(p), p);
});
