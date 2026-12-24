// Waldisney, Zuleide e Adalberto: o que volta para a Creusa, o que não volta e o que a Jessica vê no fim.
import test, { after, afterEach, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gate, startServer, testDb, wait } from './helpers.mjs';

const PORT = 4095;
const OK = { decision: 'aprovado' };
const aqui = (f) => fileURLToPath(new URL(f, import.meta.url));
let db, s, raiz, entregas, projetos;
const git = (dir, ...a) => execFileSync('git', ['-c', 'user.name=J', '-c', 'user.email=j@example.invalid', '-C', dir, ...a], { encoding: 'utf8' }).trim();

before(async () => { db = await testDb(); });
after(async () => { await db?.drop(); });
beforeEach(() => {
  raiz = mkdtempSync(join(tmpdir(), 'qualidade-'));
  entregas = join(raiz, 'entregas'); projetos = join(raiz, 'projetos');
  mkdirSync(entregas); mkdirSync(projetos);
});
afterEach(async () => { await s?.stop('SIGKILL'); s = undefined; await db.rows('DELETE FROM "Project"'); rmSync(raiz, { recursive: true, force: true }); });

const liga = async (modo = {}, env = {}) => {
  s = await startServer(db.url, PORT, {
    ENGINE: 'claude', ENTREGAS_DIR: entregas, PROJETOS_DIR: projetos, DIARIO: join(raiz, 'diario.jsonl'), MODO: JSON.stringify(modo),
    AGENT_COMMAND: JSON.stringify(['node', aqui('fake-agent.mjs')]), TEST_COMMAND: JSON.stringify(['node', aqui('fake-check.mjs')]), ...env,
  });
};
const chamadas = (etapa) => readFileSync(join(raiz, 'diario.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((c) => c.etapa === etapa);
const pede = async (repo) => (await s.post('/projects', { prompt: 'muda', repo })).json();
const aprova = async (id, g) => s.decide((await s.until(id, gate(g), g)).approval.id, OK);
const situacoes = (p) => p.approval.checks.map((c) => `${c.name}:${c.status}`);

/** Um projeto Node com commit. Os scripts leem arquivos: assim cada teste escolhe o que falha. */
function projeto(scripts, arquivos = {}) {
  const dir = join(projetos, 'app'); mkdirSync(dir);
  const todos = { 'package.json': JSON.stringify({ name: 'app', scripts }), 'package-lock.json': '{}', '.env': 'SENHA=1', '.npmrc': 'fund=false', 'src/a.txt': 'a', ...arquivos };
  for (const [f, c] of Object.entries(todos)) if (c !== null) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
  git(dir, 'init', '-q', '-b', 'main'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'app');
}
const semRodape = 'node -e "process.exit(require(\'fs\').readFileSync(\'index.html\',\'utf8\').includes(\'QUEBRA\')?(console.log(\'achei QUEBRA\'),1):0)"';
const paths = ['index.html', 'css'];

test('defeito novo volta para a Creusa com a saída; corrigido, segue', async () => {
  projeto({ lint: 'true', test: semRodape, deploy: 'touch ../../deploy' }, { 'index.html': 'ok' });
  await liga({ paths, voltas: [{ 'index.html': 'QUEBRA' }, { 'index.html': 'certo' }] });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  const p = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(situacoes(p), ['lint:passou', 'test:passou']);
  assert.equal(chamadas('codigo').length, 2);
  assert.match(chamadas('codigo')[1].prompt, /test não passou[\s\S]*achei QUEBRA/);
  assert.equal(chamadas('revisao').length, 1);
  assert.match(chamadas('revisao')[0].prompt, /- test: passou[\s\S]*\+certo/);
  // Nenhuma cópia fica para trás.
  assert.deepEqual(readdirSync(join(entregas, '.trabalho/.testes')), []);
});

test('defeito que já existia não é culpa da Creusa, e os passos seguintes rodam', async () => {
  projeto({ lint: 'echo velho; exit 1', test: 'true', build: 'test ! -e .env' }, { 'index.html': 'ok' });
  await liga({ paths });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  const p = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(situacoes(p), ['lint:ja-falhava', 'test:passou', 'build:passou']);
  assert.equal(chamadas('codigo').length, 1);
});

test('script criado agora que falha é da mudança, mesmo sem existir no commit de partida', async () => {
  projeto({ lint: 'true' }, { 'index.html': 'ok' });
  const quebrado = JSON.stringify({ scripts: { lint: 'true', test: 'exit 1' } });
  await liga({ paths: [...paths, 'package.json'], voltas: [{ 'package.json': quebrado }] }, { MAX_TRIES: '1' });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  assert.match((await s.until(id, gate('ajuda'), 'ajuda')).approval.summary, /test não passou/);
});

test('o que não dá para testar aparece como não verificado', async () => {
  for (const [scripts, arquivos, motivo] of [
    [{ test: 'true' }, { 'package-lock.json': null }, /package-lock\.json/],
    [{ dev: 'true' }, {}, /nenhum destes scripts/],
    [{}, { 'package.json': null, 'package-lock.json': null, 'main.py': 'x' }, /package\.json ou index\.html/],
  ]) {
    projeto(scripts, arquivos);
    await liga({ paths: ['css', 'novo.txt', 'pagina.html'], voltas: [{}], semIndex: true });
    const { id } = await pede('app');
    await aprova(id, 'plano');
    const p = await s.until(id, gate('merge'), 'merge');
    assert.deepEqual(situacoes(p), ['testes:nao-verificado']);
    assert.match(p.approval.checks[0].detail, motivo);
    assert.match(p.approval.summary, /Ninguém conseguiu rodar/);
    const falas = await db.rows(`SELECT payload->>'text' AS t FROM "Event" WHERE "projectId" = $1`, [id]);
    assert.ok(!falas.some((f) => /Testes passaram/.test(f.t)));
    await s.stop('SIGKILL'); await db.rows('DELETE FROM "Project"');
    rmSync(join(projetos, 'app'), { recursive: true });
  }
});

test('a tarefa 2 só começa depois da 1 aprovada', async () => {
  const t = (key) => ({ key, agent: 'dev1', title: key, acceptance: ['abre'], paths });
  await liga({ tarefas: [t('um'), t('dois'), t('tres')] });
  const { id } = await s.create();
  await aprova(id, 'plano');
  await s.until(id, gate('merge'), 'merge');
  const ordem = await db.rows('SELECT r.kind, t.key FROM "Run" r JOIN "Task" t ON t.id = r."taskId" WHERE r."projectId" = $1 AND r.kind <> \'plano\' ORDER BY r."createdAt"', [id]);
  assert.deepEqual(ordem.map((r) => `${r.kind}:${r.key}`), ['um', 'dois', 'tres'].flatMap((k) => ['codigo', 'testes', 'revisao'].map((e) => `${e}:${k}`)));
});

test('reprovação da Zuleide volta com o problema e depois passa', async () => {
  await liga({ exige: 'RODAPE', voltas: [{}, { 'css/site.css': '/*RODAPE*/' }] });
  const { id } = await s.create();
  await aprova(id, 'plano');
  const p = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(p.approval.warnings, []);
  assert.match(chamadas('codigo')[1].prompt, /Falta o rodapé\. Criar o rodapé/);
  assert.match(chamadas('revisao')[1].prompt, /volta anterior:\nA Zuleide pediu correção:\nindex\.html: Falta o rodapé/);
  assert.equal(chamadas('revisao')[0].tools, 'leitura');
});

test('seguir assim mesmo: depois do teste a Zuleide ainda revisa, e o merge mostra tudo', async () => {
  projeto({ test: semRodape, build: 'true' }, { 'index.html': 'ok' });
  await liga({ paths, voltas: [{ 'index.html': 'QUEBRA' }], exige: 'NUNCA' }, { MAX_TRIES: '1' });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  const a = (await s.until(id, gate('ajuda'), 'ajuda dos testes')).approval;
  assert.equal(a.canAccept, true);
  const [r1, r2] = await Promise.all([s.decide(a.id, OK), s.decide(a.id, OK)]);
  assert.deepEqual([r1.status, r2.status], [200, 200]);
  const b = (await s.until(id, (x) => x.approval?.gate === 'ajuda' && x.approval.id !== a.id, 'ajuda da revisão')).approval;
  assert.match(b.summary, /rodapé/);
  assert.match(chamadas('revisao')[0].prompt, /test: falhou, e a Jessica mandou seguir/);
  await s.decide(b.id, OK);
  const p = await s.until(id, gate('merge'), 'merge');
  assert.deepEqual(situacoes(p), ['test:falhou', 'build:nao-verificado']);
  assert.match(p.approval.summary, /Nem tudo passou/);
  assert.equal(p.approval.warnings.length, 2);
  assert.match(p.approval.warnings.join(), /test não passou[\s\S]*rodapé/);
  await s.decide(p.approval.id, OK);
  assert.equal((await s.until(id, (x) => x.status === 'concluido', 'fim')).branch, 'escritorio/landing-teste');
});

test('aceitar uma falha não libera outra do mesmo passo', async () => {
  const mostra = 'node -e "const t=require(\'fs\').readFileSync(\'index.html\',\'utf8\');console.log(t, Date.now());process.exit(t.includes(\'QUEBRA\')?1:0)"';
  projeto({ test: mostra }, { 'index.html': 'ok' });
  const t = (key) => ({ key, agent: 'dev1', title: key, acceptance: ['abre'], paths });
  await liga({ tarefas: [t('um'), t('dois'), t('tres')], voltas: [{ 'index.html': 'QUEBRA um' }, { 'index.html': 'QUEBRA um' }, { 'index.html': 'QUEBRA outra' }] }, { MAX_TRIES: '1' });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  const a = (await s.until(id, gate('ajuda'), 'ajuda')).approval;
  assert.match(a.summary, /^um/);
  await s.decide(a.id, OK);
  // A tarefa dois tem a mesma falha e passa direto; a três tem outra e para.
  const b = (await s.until(id, (x) => x.approval && x.approval.id !== a.id, 'ajuda da três')).approval;
  assert.match(b.summary, /^tres.*QUEBRA outra/s);
});

test('sem instalar o commit de partida, a falha continua sendo da mudança', async () => {
  projeto({ test: 'exit 1' }, { 'index.html': 'ok', 'package-lock.json': '{"QUEBRADO":1}' });
  const novo = JSON.stringify({ name: 'app', scripts: { test: 'exit 1' }, dependencies: { extra: '^1.2.3' } });
  await liga({ paths: [...paths, 'package.json'], pacotes: ['extra'], voltas: [{ 'package.json': novo }] }, { MAX_TRIES: '1' });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  await s.until(id, gate('ajuda'), 'ajuda');
  const [{ output }] = await db.rows(`SELECT output FROM "Run" WHERE "projectId" = $1 AND kind = 'testes'`, [id]);
  assert.equal(output.ok, false);
  assert.match(output.checks[0].detail, /não deu para comparar/);
});

test('se os testes nem rodaram no código final, o merge não mostra resultado antigo', async () => {
  await liga();
  const { id } = await s.create();
  await aprova(id, 'plano');
  const a = (await s.until(id, gate('merge'), 'merge')).approval;
  assert.equal(a.checks[0].status, 'passou');
  await s.stop('SIGKILL');
  await liga({}, { TEST_COMMAND: 'null', AGENT_IMAGE: 'office-nao-existe:x' });
  await s.decide(a.id, { decision: 'ajustar', feedback: 'mais', agent: 'dev1' });
  await aprova(id, 'ajuda');
  const p = await s.until(id, (x) => x.approval?.gate === 'merge' && x.approval.id !== a.id, 'novo merge');
  assert.deepEqual(situacoes(p), ['testes:nao-verificado']);
  assert.match(p.approval.summary, /Ninguém conseguiu rodar/);
});

test('diff grande vira a lista completa de arquivos', async () => {
  await liga({ paths: ['**'], voltas: [Object.fromEntries(Array.from({ length: 130 }, (_, i) => [`css/f${i}.css`, 'a'.repeat(600)]))] });
  const { id } = await s.create();
  await aprova(id, 'plano');
  await s.until(id, gate('merge'), 'merge');
  const { prompt } = chamadas('revisao')[0];
  for (let i = 0; i < 130; i++) assert.ok(prompt.includes(`- css/f${i}.css`), i);
  assert.ok(prompt.length < 10_000);
});

test('ajuda sem código pronto não aceita seguir', async () => {
  await liga({ orcamento: true });
  const { id } = await s.create();
  await aprova(id, 'plano');
  const { approval } = await s.until(id, gate('ajuda'), 'ajuda');
  assert.equal(approval.canAccept, undefined);
  assert.equal((await s.decide(approval.id, OK)).status, 400);
});

test('o guia do Adalberto chega à Creusa e à Zuleide, e não vai para o projeto', async () => {
  await liga({ tarefas: [
    { key: 'visual', agent: 'design', title: 'Guia', acceptance: ['tem cores'], paths: ['guia'] },
    { key: 'pagina', agent: 'dev1', title: 'Página', acceptance: ['abre'], paths },
  ] });
  const { id } = await s.create();
  await aprova(id, 'plano');
  await aprova(id, 'merge');
  const p = await s.until(id, (x) => x.status === 'concluido', 'fim');
  assert.equal(chamadas('design').length, 1);
  assert.match(chamadas('codigo')[0].prompt, /use verde #0a5/);
  assert.match(chamadas('revisao')[0].prompt, /use verde #0a5/);
  assert.equal(git(p.folder, 'ls-tree', '-r', '--name-only', 'main'), 'css/site.css\nindex.html');
  assert.equal(git(p.folder, 'log', '--all', '--format=%B').includes('GUIA'), false);
});

test('aprovação de merge gravada antes desta versão continua abrindo', async () => {
  await liga();
  const { id } = await s.create();
  await aprova(id, 'plano');
  const { changes } = (await s.until(id, gate('merge'), 'merge')).approval;
  await db.rows(`UPDATE "Approval" SET data = data->'changes' WHERE gate = 'merge'`);
  const antiga = (await s.get(id)).approval;
  assert.deepEqual(antiga.changes, changes);
  assert.deepEqual(antiga.checks, []);
  assert.equal((await s.decide(antiga.id, OK)).status, 200);
});

test('queda no meio do teste: a cópia some e a etapa recomeça', async () => {
  projeto({ test: 'sleep 1.5' }, { 'index.html': 'ok' });
  await liga({ paths });
  const { id } = await pede('app');
  await aprova(id, 'plano');
  const testes = join(entregas, '.trabalho/.testes');
  for (let i = 0; i < 100 && !(existsSync(testes) && readdirSync(testes).length); i++) await wait(30);
  await wait(200);
  await s.stop('SIGKILL');
  assert.equal(readdirSync(testes).length, 1);
  await liga({ paths });
  assert.deepEqual(situacoes(await s.until(id, gate('merge'), 'merge')), ['test:passou']);
  assert.deepEqual(readdirSync(testes), []);
  assert.equal(chamadas('codigo').length, 1);
});

test('página estática: caminho quebrado e JavaScript inválido reprovam; o resto passa', () => {
  const confere = (arquivos) => {
    const dir = mkdtempSync(join(raiz, 'pagina-'));
    for (const [f, c] of Object.entries(arquivos)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), c); }
    const { status, stdout, stderr } = spawnSync('node', [aqui('../../agent-claude/src/page.ts')], { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH, NODE_NO_WARNINGS: '1' } });
    assert.equal(stderr, '');
    return [status, stdout];
  };
  const bom = {
    'index.html': `<a href="#x"></a><a href="https://x.y/z"></a><a href="mailto:a@b.c"></a><a href="sobre/"></a><img src='img/a%20b.svg?v=1'>
      <!-- <img src="velho.png"> --><script>const h = '<img src="nada.png">';</script><script src="/js/m.js" type="module"></script>
      <script type="module">import "/js/n.js"; await 1;</script><script type="application/json">{"a": 1}</script><a data-x="src=nada" href=sobre/index.html>use src=foto</a>`,
    'sobre/index.html': '<a href="../index.html#topo"></a>', 'img/a b.svg': 'x', 'js/m.js': 'import { a } from "./n.js"; a();', 'js/n.js': 'export const a = () => 1;', 'js/c.js': 'with (Math) { max(1, 2); }',
  };
  assert.deepEqual(confere(bom), [0, '']);
  for (const [muda, motivo] of [
    [{ 'sobre/index.html': '<img src="foto.png">' }, /sobre\/index\.html: não achei foto\.png/],
    [{ 'sobre/index.html': '<a href="../../fora.html"></a>' }, /não achei/],
    [{ 'sobre/index.html': '<img src=foto.png>' }, /não achei foto\.png/],
    [{ 'sobre/index.html': '<script>const = 1</script>' }, /sobre\/index\.html, script 1: .*SyntaxError/],
    [{ 'js/n.js': 'const = 1' }, /js\/n\.js: .*SyntaxError/],
  ]) {
    const [status, saida] = confere({ ...bom, ...muda });
    assert.equal(status, 1);
    assert.match(saida, motivo);
  }
  assert.match(confere({ 'a.html': '' })[1], /Falta o index\.html/);
});
