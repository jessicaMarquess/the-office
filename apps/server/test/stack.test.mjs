// Projeto novo com stack e pacotes aprovados: quem escolhe versão, quem gera o lockfile e o que é recusado.
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { problems } from '../dist/runners/packages.js';
import { gate, startServer, testDb, wait } from './helpers.mjs';

const PORT = 4094;
const OK = { decision: 'aprovado' };
const aqui = (f) => fileURLToPath(new URL(f, import.meta.url));
let db, s, raiz, entregas, projetos;
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=J', '-c', 'user.email=j@example.invalid', '-C', dir, ...a], { encoding: 'utf8' }).trim();

before(async () => { db = await testDb(); });
after(async () => { await db?.drop(); });
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'stack-'));
  entregas = join(raiz, 'entregas'); projetos = join(raiz, 'projetos');
  mkdirSync(entregas); mkdirSync(projetos);
});
afterEach(async () => { await s?.stop('SIGKILL'); s = undefined; await db.rows('DELETE FROM "Project"'); rmSync(raiz, { recursive: true, force: true }); });

/** O ambiente dos testes é isolado: o que o instalador de mentira precisa saber vai no comando. */
const instalador = (...env) => ({ TEST_COMMAND: JSON.stringify(['env', ...env, 'node', aqui('fake-check.mjs')]) });
const liga = async (modo = {}, env = {}) => {
  s = await startServer(db.url, PORT, {
    ENGINE: 'claude', ENTREGAS_DIR: entregas, PROJETOS_DIR: projetos, DIARIO: join(raiz, 'diario.jsonl'), MODO: JSON.stringify(modo),
    AGENT_COMMAND: JSON.stringify(['node', aqui('fake-agent.mjs')]), TEST_COMMAND: JSON.stringify(['node', aqui('fake-check.mjs')]), ...env,
  });
};
const chamadas = (etapa) => readFileSync(join(raiz, 'diario.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c.etapa === etapa);
const aprova = async (id, g) => s.decide((await s.until(id, gate(g), g)).approval.id, OK);

const scripts = { dev: 'true', typecheck: 'true', test: 'test -f src/a.ts', build: 'true' };
const base = (mais = {}) => JSON.stringify({ name: 'app', private: true, scripts, dependencies: { react: '1.2.3' }, ...mais });
const novo = { paths: ['**'], semIndex: true, pacotes: ['react'], voltas: [{ 'package.json': base(), 'src/a.ts': 'a' }] };

test('plano com stack vira base com o lockfile do servidor no mesmo commit', async () => {
  await liga(novo);
  const { id } = await s.create();
  const { plan } = (await s.until(id, gate('plano'), 'plano')).approval;
  assert.deepEqual(plan.packages, [{ name: 'react', reason: 'Precisa', version: '1.2.3' }]);
  assert.deepEqual(plan.nextSteps, ['Login']);
  await aprova(id, 'plano');
  const m = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(m.approval.checks.map((c) => `${c.name}:${c.status}`), ['typecheck:passou', 'test:passou', 'build:passou']);
  const [codigo] = chamadas('codigo');
  assert.deepEqual(codigo.biblioteca, ['react']);
  assert.match(codigo.prompt, /- react 1\.2\.3: Precisa/);
  assert.match(codigo.system, /projeto Node com TypeScript/);
  // A Zuleide sabe dos pacotes e não lê o lockfile.
  assert.match(chamadas('revisao')[0].prompt, /react 1\.2\.3/);
  assert.doesNotMatch(chamadas('revisao')[0].prompt, /gerado para/);
  assert.equal(m.runCommand, null);
  await s.decide(m.approval.id, OK);
  const p = await s.until(id, (x) => x.status === 'concluido', 'fim');
  assert.equal(p.runCommand, `cd '${p.folder}' && pnpm install && pnpm dev`);
  assert.deepEqual(git(p.folder, 'show', '--name-only', '--format=', 'creusa').split('\n'), ['css/site.css', 'package.json', 'pnpm-lock.yaml', 'src/a.ts']);
  assert.equal(git(p.folder, 'rev-list', '--count', 'creusa'), '2');
  assert.deepEqual(readdirSync(join(entregas, '.trabalho/.testes')), []);
});

test('pacote que não existe volta para a Neuza', async () => {
  await liga({ ...novo, pacotes: ['nao-existe-x', 'react'], pacotes2: ['react'] });
  const { id } = await s.create();
  const p = await s.until(id, gate('plano'), 'plano');
  assert.deepEqual(p.approval.plan.packages.map((x) => x.name), ['react']);
  assert.match(chamadas('plano')[1].prompt, /não existem no npm: nao-existe-x/);
});

test('recusa volta para a Creusa na mesma execução, com o trabalho dela na pasta', async () => {
  await liga({ ...novo, voltas: [{ 'package.json': base({ dependencies: { react: '1.2.3', intruso: '1.0.0' } }), 'src/a.ts': 'a' }, { 'package.json': base() }] });
  const { id } = await s.create();
  await aprova(id, 'plano');
  const p = await s.until(id, gate('merge'), 'merge');
  const [um, dois] = chamadas('codigo');
  assert.match(dois.prompt, /os arquivos estão na pasta[\s\S]*intruso não está nos pacotes aprovados/);
  assert.ok(dois.arquivos.includes('src'));
  assert.ok(Math.abs(um.budget - dois.budget - 0.2) < 1e-6);
  // plano, duas chamadas da Creusa e uma revisão: tudo conta uma vez só.
  assert.ok(Math.abs(p.spentUsd - (0.1 + 0.4 + 0.03)) < 1e-6, p.spentUsd);
  const runs = await db.rows(`SELECT count(*)::int AS n FROM "Run" WHERE "projectId" = $1 AND kind = 'codigo'`, [id]);
  assert.equal(runs[0].n, 1);
});

test('lockfile que busca pacote fora do npm é recusado', async () => {
  await liga(novo, instalador('LOCK=packages:\n  x@1:\n    resolution: {tarball: https://mau.example/x.tgz}'));
  const { id } = await s.create();
  await aprova(id, 'plano');
  assert.match((await s.until(id, gate('ajuda'), 'ajuda')).approval.summary, /fora do registro do npm/);
});

test('projeto novo com pacotes e sem teste é reprovado', async () => {
  const { test: _, ...sem } = scripts;
  await liga({ ...novo, voltas: [{ 'package.json': base({ scripts: sem }) }] }, { MAX_TRIES: '1' });
  const { id } = await s.create();
  await aprova(id, 'plano');
  assert.match((await s.until(id, gate('ajuda'), 'ajuda')).approval.summary, /base do projeto está incompleta.*test/s);
});

test('projeto novo com package.json e sem pacotes também precisa da base completa', async () => {
  await liga({ ...novo, pacotes: undefined, voltas: [{ 'package.json': JSON.stringify({ scripts: { test: 'true' } }) }] }, { MAX_TRIES: '1' });
  const { id } = await s.create();
  await aprova(id, 'plano');
  assert.match((await s.until(id, gate('ajuda'), 'ajuda')).approval.summary, /Falta no package\.json da raiz: typecheck, build/);
});

test('pacote sem versão que combine volta para a Neuza', async () => {
  await liga({ ...novo, pacotes: ['nao-combina-x', 'react'], pacotes2: ['react'] });
  const { id } = await s.create();
  await s.until(id, gate('plano'), 'plano');
  assert.match(chamadas('plano')[1].prompt, /Nenhuma versão[\s\S]*nao-combina-x/);
});

test('pacote aprovado entra em projeto existente com o gerenciador dele; sem lockfile, a Neuza replaneja', async () => {
  const dir = join(projetos, 'app'); mkdirSync(dir);
  const antes = { name: 'app', scripts: { test: 'true' }, dependencies: { velho: '^3.0.0' } };
  writeFileSync(join(dir, 'package.json'), JSON.stringify(antes)); writeFileSync(join(dir, 'package-lock.json'), '{}'); writeFileSync(join(dir, '.npmrc'), 'x=1');
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'app');
  const depois = JSON.stringify({ ...antes, dependencies: { velho: '^3.0.0', react: '1.2.3' } });
  await liga({ paths: ['css', 'package.json'], semIndex: true, pacotes: ['react', 'velho'], voltas: [{ 'package.json': depois }] });
  const { id } = await (await s.post('/projects', { prompt: 'muda', repo: 'app' })).json();
  // O que o projeto já usa não é pacote novo.
  assert.deepEqual((await s.until(id, gate('plano'), 'plano')).approval.plan.packages.map((p) => p.name), ['react']);
  await aprova(id, 'plano');
  await aprova(id, 'merge');
  const { branch, runCommand } = await s.until(id, (x) => x.status === 'concluido', 'fim');
  assert.equal(runCommand, null);
  assert.deepEqual(git(dir, 'diff', '--name-only', 'main', branch).split('\n'), ['css/site.css', 'package-lock.json', 'package.json']);
  assert.match(git(dir, 'show', `${branch}:package-lock.json`), /^gerado para .*react/);

  git(dir, 'rm', '-q', 'package-lock.json'); git(dir, 'commit', '-qm', 'sem lock');
  const outro = await (await s.post('/projects', { prompt: 'muda', repo: 'app' })).json();
  assert.match((await s.until(outro.id, gate('ajuda'), 'ajuda')).approval.summary, /não aceita pacote novo/);
});

test('queda enquanto o lockfile é gerado: recomeça sem commit repetido nem pasta sobrando', async () => {
  await liga(novo, instalador('DEMORA_LOCK=1500'));
  const { id } = await s.create();
  await aprova(id, 'plano');
  const lock = join(entregas, '.trabalho/.testes');
  const gerando = () => existsSync(lock) && readdirSync(lock).some((r) => existsSync(join(lock, r, 'lockfile')));
  for (let i = 0; i < 200 && !gerando(); i++) await wait(30);
  assert.ok(gerando());
  await s.stop('SIGKILL');
  await liga(novo);
  const p = await s.until(id, gate('merge'), 'merge');
  assert.equal(git(p.folder.replace('/.trabalho', '').replace(/\/dev1$/, ''), 'rev-list', '--count', 'creusa'), '2');
  assert.deepEqual(readdirSync(lock), []);
});

test('o aviso de "projeto que a equipe não vê" some quando ela comenta o plano', async () => {
  await liga(novo);
  const { id } = await s.create();
  const a = (await s.until(id, gate('plano'), 'plano')).approval;
  await s.decide(a.id, { decision: 'ajustar', feedback: 'dá para corrigir e seguir a stack?' });
  await s.until(id, (x) => x.approval?.gate === 'plano' && x.approval.id !== a.id, 'plano 2');
  const [um, dois] = chamadas('plano');
  assert.match(um.system, /não está vendo esse projeto/);
  assert.doesNotMatch(dois.system, /não está vendo esse projeto/);
});

test('cada tentativa de burlar o instalador tem um motivo', () => {
  const aprovados = [{ name: 'react', reason: 'x', version: '1.2.3' }, { name: '@a/b', reason: 'x', version: '2.0.0' }];
  const velho = { scripts: { postinstall: 'antigo' }, dependencies: { velho: '^3.0.0', deles: 'github:a/b' }, pnpm: { overrides: { x: '1' } } };
  const ve = (arquivos, antes = { 'package.json': JSON.stringify(velho) }) => {
    const before = new Map(Object.entries(antes));
    const after = new Map([...before, ...Object.entries(arquivos).map(([f, c]) => [f, typeof c === 'string' ? c : JSON.stringify(c)])]);
    return problems({ before, after, changed: Object.keys(arquivos) }, aprovados);
  };
  const com = (dependencies, mais = {}) => ({ 'package.json': { ...velho, dependencies: { ...velho.dependencies, ...dependencies }, ...mais } });
  const passa = [
    com({ react: '1.2.3', '@a/b': '2.0.0' }), com({ '@types/react': '^19.0.0', '@types/a__b': '1.0.0' }),
    com({ interno: 'workspace:*' }, { name: 'interno' }), com({}, { peerDependencies: { velho: '>=2' } }),
    { 'apps/web/package.json': { dependencies: { velho: '^3.0.0' }, scripts: { build: 'x', prebuild: 'y' } } },
    { 'pnpm-workspace.yaml': "packages: ['apps/*', packages/*]\n" },
    { 'pnpm-workspace.yaml': '# pastas\npackages:\n  - apps/*\n  - "packages/*"\n' },
  ];
  for (const arquivos of passa) assert.deepEqual(ve(arquivos), [], JSON.stringify(arquivos));
  for (const [arquivos, motivo] of [
    [com({ intruso: '1.0.0' }), /intruso não está nos pacotes aprovados/],
    [com({ '@types/intruso': '1.0.0' }), /não está nos pacotes aprovados/],
    [com({ react: '1.0.0' }), /versão aprovada, "1\.2\.3"/], [com({ react: '^1.2.3' }), /sem \^/], [com({ react: '~1.2.3' }), /sem \^/],
    [{ 'apps/web/package.json': { dependencies: { deles: 'github:a/b' } } }, /não pode mudar|registro/], [com({}, { devDependencies: { deles: 'github:a/b' } }), /não pode mudar|registro/],
    [com({ velho: '^2.0.0' }), /versão de velho não pode mudar/],
    ...['npm:mau@1.2.3', 'git+https://x.y/z', 'file:../x', 'mau/react', 'https://x.y/r.tgz', 'link:/etc', 'latest', '1.tgz'].map((v) => [com({ react: v }), /precisa vir do registro/]),
    [com({}, { optionalDependencies: { intruso: '1' } }), /intruso/],
    [com({}, { peerDependencies: { intruso: '1' } }), /intruso/],
    [com({ interno: 'workspace:*' }), /interno/],
    [com({}, { scripts: { postinstall: 'outro' } }), /"postinstall" roda sozinho/],
    ...['preinstall', 'install', 'prepare', 'prepublish', 'pnpm:devPreinstall'].map((n) => [com({}, { scripts: { [n]: 'x' } }), /roda sozinho/]),
    ...['overrides', 'resolutions', 'packageManager', 'workspaces'].map((n) => [com({}, { [n]: { x: '1' } }), /não pode ser criado/]),
    [com({}, { pnpm: { onlyBuiltDependencies: ['x'] } }), /"pnpm" não pode/],
    [{ 'package.json': '{' }, /JSON válido/],
    [{ 'package.json': { dependencies: ['x'] } }, /precisa ter só textos|aprovados/],
    [{ '.npmrc': 'registry=x' }, /manda no instalador/], [{ 'apps/web/.npmrc': 'x' }, /manda no instalador/], [{ '.pnpmfile.cjs': 'x' }, /manda no instalador/],
    [{ 'pnpm-lock.yaml': 'x' }, /gerado pelo servidor/], [{ 'yarn.lock': 'x' }, /gerado pelo servidor/],
    [{ 'pnpm-workspace.yaml': 'packages:\n  - apps/*\nonlyBuiltDependencies:\n  - x\n' }, /só a lista/],
    [{ 'pnpm-workspace.yaml': "packages: ['../fora']\n" }, /só a lista/], [{ 'pnpm-workspace.yaml': 'packages: [a, {b: c}]\n' }, /só a lista/],
    [{ 'pnpm-workspace.yaml': 'packages:\n  - ../fora\n' }, /só a lista/],
  ]) assert.match(ve(arquivos).join('\n'), motivo, JSON.stringify(arquivos));
});

test('versões: combina os pedidos entre pacotes, respeita o projeto e avisa o que não existe', async () => {
  const v = (mais = {}) => mais;
  const docs = {
    orm: { 'dist-tags': { latest: '8.0.1' }, versions: { '7.9.0': v(), '7.10.1': v(), '8.0.1': v(), '9.0.0-beta.1': v() } },
    login: { 'dist-tags': { latest: '1.7.0' }, versions: { '1.7.0': v({ peerDependencies: { orm: '^6.0.0 || ^7.0.0', tela: '*' } }) } },
    rotas: { 'dist-tags': { latest: '7.0.0' }, versions: { '6.4.0': v({ peerDependencies: { tela: '>=16' } }), '7.0.0': v({ peerDependencies: { tela: '>=19' } }) } },
    futuro: { 'dist-tags': { latest: '3.0.0' }, versions: { '1.0.0': v(), '2.0.0': v({ deprecated: 'não use' }), '3.0.0': v({ engines: { node: '>=99' } }) } },
    so99: { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': v({ engines: { node: '>=99' } }) } },
    briga: { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': v({ peerDependencies: { futuro: '^9.0.0' } }) } },
    opcional: { 'dist-tags': { latest: '1.0.0' }, versions: { '1.0.0': v({ peerDependencies: { futuro: '^9.0.0' }, peerDependenciesMeta: { futuro: { optional: true } } }) } },
    '@types/node': { 'dist-tags': { latest: '99.0.0' }, versions: { [`${process.versions.node.split('.')[0]}.1.0`]: v(), '99.0.0': v() } },
  };
  const http = createServer((q, r) => { const d = docs[decodeURIComponent(q.url.slice(1))]; r.writeHead(d ? 200 : 404).end(JSON.stringify(d ?? {})); });
  await new Promise((r) => http.listen(0, '127.0.0.1', r));
  try {
    const pergunta = async (fixed) => JSON.parse((await promisify(execFile)('node', [aqui('../../agent-claude/src/versions.ts'), JSON.stringify({ names: [...Object.keys(docs), 'nada'], fixed })], {
      env: { PATH: process.env.PATH, NODE_NO_WARNINGS: '1', REGISTRY_URL: `http://127.0.0.1:${http.address().port}` },
    })).stdout);
    const node = `${process.versions.node.split('.')[0]}.1.0`;
    assert.deepEqual(await pergunta({}), { orm: '7.10.1', login: '1.7.0', rotas: '7.0.0', futuro: '1.0.0', so99: 'incompativel', briga: 'incompativel', opcional: '1.0.0', '@types/node': node, nada: null });
    assert.equal((await pergunta({ tela: '^18.2.0', interno: 'workspace:*' })).rotas, '6.4.0');
    assert.equal((await pergunta({ tela: '^15.0.0' })).rotas, 'incompativel');
  } finally { http.close(); }
});
