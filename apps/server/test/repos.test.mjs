// Projetos que já existem: o original só ganha uma branch, e só depois da aprovação.
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gate, startServer, testDb, wait } from './helpers.mjs';

const PORT = 4097;
const OK = { decision: 'aprovado' };
let db, s, raiz, entregas, projetos, loja;
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=J', '-c', 'user.email=j@example.invalid', '-C', dir, ...a], { encoding: 'utf8' }).trim();

before(async () => { db = await testDb(); });
after(async () => { await db?.drop(); });
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'repos-'));
  entregas = join(raiz, 'entregas'); projetos = join(raiz, 'projetos'); loja = join(projetos, 'loja da jec');
  mkdirSync(entregas); mkdirSync(join(loja, 'config'), { recursive: true });
  git(loja, 'init', '-q', '-b', 'principal');
  writeFileSync(join(loja, 'index.html'), '<p>loja</p>\n');
  writeFileSync(join(loja, 'crlf.txt'), 'a\r\nb\r\n');
  writeFileSync(join(loja, '.gitattributes'), '* text=auto\n*.bin filter=lfs\n');
  writeFileSync(join(loja, '.env'), 'SENHA=1\n');
  writeFileSync(join(loja, '.env.example'), 'SENHA=\n');
  writeFileSync(join(loja, 'config/chave.pem'), 'segredo\n');
  symlinkSync('/etc/hostname', join(loja, 'atalho'));
  git(loja, 'add', '-A'); git(loja, 'commit', '-qm', 'loja');
  // Uma mudança sem commit e um hook que não pode rodar.
  writeFileSync(join(loja, 'index.html'), '<p>loja, mexendo</p>\n');
  for (const h of ['reference-transaction', 'post-checkout', 'pre-commit']) {
    writeFileSync(join(loja, '.git/hooks', h), `#!/bin/sh\ntouch "${raiz}/hook"\n`); chmodSync(join(loja, '.git/hooks', h), 0o755);
  }
});
afterEach(async () => { await s?.stop('SIGKILL'); s = undefined; await db.rows('DELETE FROM "Project"'); rmSync(raiz, { recursive: true, force: true }); });

const liga = async (modo = {}, env = {}) => {
  s = await startServer(db.url, PORT, {
    ENGINE: 'claude', ENTREGAS_DIR: entregas, PROJETOS_DIR: projetos, DIARIO: join(raiz, 'diario.jsonl'), MODO: JSON.stringify(modo),
    AGENT_COMMAND: JSON.stringify(['node', fileURLToPath(new URL('fake-agent.mjs', import.meta.url))]),
    TEST_COMMAND: JSON.stringify(['node', fileURLToPath(new URL('fake-check.mjs', import.meta.url))]), ...env,
  });
};
const chamadas = () => (existsSync(join(raiz, 'diario.jsonl')) ? readFileSync(join(raiz, 'diario.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []);
const pede = async (repo = 'loja da jec') => (await s.post('/projects', { prompt: 'muda', repo })).json();
const aprova = async (id, g) => s.decide((await s.until(id, gate(g), g)).approval.id, OK);
const fim = (id) => s.until(id, (x) => x.status === 'concluido', 'fim');
const erros = async (id) => (await db.rows('SELECT error FROM "Run" WHERE "projectId" = $1 AND error IS NOT NULL', [id])).map((r) => r.error).join('\n');
/** Tudo do repositório, byte a byte, inclusive índice e referências. */
const foto = (dir) => readdirSync(dir, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile()).map((e) => { const p = join(e.parentPath, e.name); return `${p} ${statSync(p).mtimeMs} ${readFileSync(p, 'base64')}`; }).sort();

test('o original fica idêntico até a aprovação e depois só ganha a branch', async () => {
  await liga();
  const antes = foto(loja);
  const { id, skipped } = await pede();
  assert.equal(skipped, 1);
  await aprova(id, 'plano');
  const p = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(foto(loja), antes);
  assert.deepEqual(p.approval.changes, { total: 2, files: [{ path: 'css/site.css', added: 1, removed: 0 }, { path: 'index.html', added: 1, removed: 0 }] });
  // O agente parte do commit, não vê segredo nem link, e recebe o resto.
  assert.deepEqual(readdirSync(p.folder).sort(), ['.env.example', '.gitattributes', 'config', 'crlf.txt', 'css', 'index.html'].filter((f) => f !== 'config'));
  assert.equal(readFileSync(join(p.folder, 'index.html'), 'utf8'), '<p>loja</p>\n<h1>Olá</h1>\n');

  await s.decide(p.approval.id, OK);
  const q = await fim(id);
  assert.equal(q.branch, 'escritorio/landing-teste');
  assert.equal(q.folder, loja);
  assert.deepEqual(git(loja, 'for-each-ref', '--format=%(refname)').split('\n'), ['refs/heads/escritorio/landing-teste', 'refs/heads/principal']);
  assert.equal(git(loja, 'branch', '--show-current'), 'principal');
  assert.equal(readFileSync(join(loja, 'index.html'), 'utf8'), '<p>loja, mexendo</p>\n');
  const fora = (f) => !/\.git\/(objects|refs|logs)\//.test(f);
  assert.deepEqual(foto(loja).filter(fora), antes.filter(fora));
  // Protegidos seguem iguais no commit entregue.
  assert.equal(git(loja, 'diff', '--name-only', 'principal', q.branch), 'css/site.css\nindex.html');
  assert.equal(git(loja, 'show', `${q.branch}:.env`), 'SENHA=1');
  assert.match(git(loja, 'ls-tree', q.branch, 'atalho'), /^120000/);
  assert.ok(!existsSync(join(raiz, 'hook')));
  assert.equal(git(loja, 'fsck', '--strict'), '');
});

test('a Neuza recebe o projeto só para ler', async () => {
  await liga();
  const { id } = await pede();
  await s.until(id, gate('plano'), 'plano');
  assert.equal(chamadas()[0].tools, 'leitura');
  assert.ok(chamadas()[0].arquivos.includes('index.html'));
  assert.ok(!chamadas()[0].arquivos.some((f) => ['.env', '.git', 'atalho'].includes(f)));
});

test('mexer em segredo ou recriar o link é recusado', async () => {
  for (const [cria, paths] of [['.env', ['index.html', 'css']], ['.env.local', ['index.html', 'css', '.env.*']], ['atalho', ['index.html', 'css', 'atalho']]]) {
    await liga({ cria, paths });
    const { id } = await pede();
    const p = await s.until(id, (x) => x.approval, 'plano ou ajuda');
    if (p.approval.gate === 'plano') { await s.decide(p.approval.id, OK); await s.until(id, gate('ajuda'), 'ajuda'); }
    assert.match(await erros(id), /protegido|fora do combinado|não pode mexer/, cria);
    await s.stop('SIGKILL'); await db.rows('DELETE FROM "Project"');
  }
});

test('plano que libera o projeto inteiro é recusado', async () => {
  await liga({ paths: ['**'] });
  const { id } = await pede();
  await s.until(id, gate('ajuda'), 'ajuda');
  assert.match(await erros(id), /projeto inteiro/);
});

test('a lista só tem repositórios de verdade, e nada fora dela é aceito', async () => {
  mkdirSync(join(projetos, 'sem-git'));
  const fora = join(raiz, 'fora'); mkdirSync(fora); git(fora, 'init', '-q'); git(fora, 'commit', '-q', '--allow-empty', '-m', 'x');
  symlinkSync(fora, join(projetos, 'link'));
  git(loja, 'worktree', 'add', '-q', join(projetos, 'arvore'), '-b', 'outra');
  mkdirSync(join(projetos, 'vazio')); git(join(projetos, 'vazio'), 'init', '-q');
  cpSync(fora, join(entregas, 'landing'), { recursive: true });
  await liga();
  assert.deepEqual(await (await fetch(`${s.api}/repos`)).json(), ['loja da jec', 'vazio', 'entregas/landing']);
  for (const nome of ['link', 'arvore', 'sem-git', 'vazio', '../fora', fora, 'loja da jec/.git', 'entregas/../../fora', '.'])
    assert.equal((await s.post('/projects', { prompt: 'x', repo: nome })).status, 400, nome);
  assert.equal((await db.rows('SELECT count(*)::int AS n FROM "Project"'))[0].n, 0);
});

test('o próprio escritório não aparece, e no modo simulado a lista é vazia', async () => {
  const pai = fileURLToPath(new URL('../../../..', import.meta.url));
  await liga({}, { PROJETOS_DIR: pai });
  const lista = await (await fetch(`${s.api}/repos`)).json();
  assert.ok(!lista.some((n) => /jesga.?s[_-]office/.test(n)), lista.join());
  await s.stop('SIGKILL');
  await liga({}, { ENGINE: 'fake' });
  assert.deepEqual(await (await fetch(`${s.api}/repos`)).json(), []);
  assert.equal((await s.post('/projects', { prompt: 'x', repo: 'loja da jec' })).status, 400);
});

test('projeto entregue pela equipe pode continuar', async () => {
  await liga();
  const a = await s.create();
  await aprova(a.id, 'plano'); await aprova(a.id, 'merge'); await fim(a.id);
  const b = await pede('entregas/landing-teste');
  await aprova(b.id, 'plano'); await aprova(b.id, 'merge');
  const q = await fim(b.id);
  assert.equal(git(q.folder, 'show', `${q.branch}:index.html`), '<h1>Olá</h1>\n<h1>Olá</h1>');
  assert.equal(git(q.folder, 'status', '--porcelain'), '');
});

test('branch que já existe ganha sufixo, e repetir a entrega não cria outra', async () => {
  git(loja, '-c', 'core.hooksPath=/dev/null', 'branch', 'escritorio/landing-teste');
  await liga();
  const { id } = await pede();
  await aprova(id, 'plano'); await aprova(id, 'merge');
  assert.equal((await fim(id)).branch, 'escritorio/landing-teste-2');
  await s.stop('SIGKILL');
  // Como se tivesse caído depois de criar a branch e antes de gravar.
  await db.rows(`UPDATE "Run" SET status = 'fila', output = NULL WHERE kind = 'entrega'`);
  await db.rows(`UPDATE "Project" SET status = 'rodando', stage = 'entrega', branch = 'escritorio/landing-teste'`);
  await liga();
  assert.equal((await fim(id)).branch, 'escritorio/landing-teste-2');
  assert.equal(git(loja, 'for-each-ref', 'refs/heads/escritorio').split('\n').length, 2);
});

test('queda enquanto a Neuza lê ou a Creusa escreve não duplica commit', async () => {
  await liga({ demora: 1200, demoraPlano: 1200 });
  const { id } = await pede();
  const cai = async (n) => {
    for (let i = 0; i < 100 && chamadas().length < n; i++) await wait(30);
    await wait(200); await s.stop('SIGKILL'); await liga({ demora: 1200 });
  };
  await cai(1);
  await aprova(id, 'plano');
  await cai(3);
  await s.until(id, gate('merge'), 'merge');
  const [{ folder }] = await db.rows('SELECT folder FROM "Project"');
  assert.equal(git(join(entregas, folder), 'rev-list', '--count', 'main..creusa'), '1');
});

test('clone raso também serve', async () => {
  git(loja, '-c', 'core.hooksPath=/dev/null', 'commit', '-qam', 'segundo');
  execFileSync('git', ['clone', '-q', '--depth=1', `file://${loja}`, join(projetos, 'raso')]);
  await liga();
  const { id } = await pede('raso');
  await aprova(id, 'plano'); await aprova(id, 'merge');
  const q = await fim(id);
  assert.equal(git(q.folder, 'rev-list', '--count', `principal..${q.branch}`), '1');
});

test('revisão: olhar o projeto não roda filtro configurado nele', async () => {
  writeFileSync(join(loja, '.git/info/attributes'), '*.html filter=mau\n');
  writeFileSync(join(loja, 'index.html'), '<p>LOJA</p>\n'); // mesmo tamanho: obriga o Git a comparar o conteúdo
  git(loja, 'config', 'filter.mau.clean', `touch "${raiz}/filtro"; cat`);
  git(loja, 'config', 'filter.mau.process', `touch "${raiz}/filtro"`);
  await liga();
  assert.equal((await pede()).skipped, 1);
  assert.ok(!existsSync(join(raiz, 'filtro')));
});

test('revisão: só o .env.example é visível', async () => {
  for (const f of ['.env.sample', '.env.template']) writeFileSync(join(loja, f), 'x');
  git(loja, '-c', 'core.hooksPath=/dev/null', 'add', '-A'); git(loja, '-c', 'core.hooksPath=/dev/null', 'commit', '-qm', 'envs');
  await liga();
  const { id } = await pede();
  await s.until(id, gate('plano'), 'plano');
  assert.deepEqual(chamadas()[0].arquivos.filter((f) => f.startsWith('.env')), ['.env.example']);
});

test('revisão: plano que cita um link é recusado antes de gastar com código', async () => {
  for (const caminho of ['atalho', './atalho/', 'atalho/dentro.txt']) {
    await liga({ paths: ['index.html', caminho] });
    const { id } = await pede();
    assert.equal((await s.until(id, (x) => x.approval, 'ajuda')).approval.gate, 'ajuda', caminho);
    assert.match(await erros(id), /não pode mexer/);
    assert.ok(chamadas().every((c) => c.tools === 'leitura'));
    await s.stop('SIGKILL'); await db.rows('DELETE FROM "Project"');
  }
});

test('revisão: conta cada arquivo novo sem commit e recusa projeto sem arquivos', async () => {
  mkdirSync(join(loja, 'novos')); for (const n of [1, 2, 3]) writeFileSync(join(loja, 'novos', `${n}.txt`), 'x');
  const oco = join(projetos, 'oco'); mkdirSync(oco); git(oco, 'init', '-q'); git(oco, 'commit', '-q', '--allow-empty', '-m', 'x');
  await liga();
  assert.equal((await s.post('/projects', { prompt: 'x', repo: 'oco' })).status, 400);
  assert.equal((await pede()).skipped, 4);
});

test('referências ficam fora da cópia de um projeto existente', async () => {
  await liga();
  const attachments = [{ name: 'guia.md', base64: Buffer.from('# Loja').toString('base64') }];
  const { id } = await (await s.post('/projects', { prompt: 'muda', repo: 'loja da jec', attachments })).json();
  await aprova(id, 'plano');
  await s.until(id, gate('merge'));
  assert.deepEqual(chamadas().map((c) => c.tools), ['leitura', 'arquivos', 'leitura']);
  for (const c of chamadas().slice(0, 2)) {
    assert.equal(c.anexos[0].base64, attachments[0].base64);
    assert.ok(!c.arquivos.includes('1.txt'));
    assert.ok(!existsSync(c.refs));
  }
});
