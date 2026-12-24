import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { access, lstat, mkdir, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises';
import { basename, dirname, join, relative } from 'node:path';
import { promisify } from 'node:util';
import { BadRequestException } from '@nestjs/common';
import type { Changes } from '@office/contracts';
import { config, office } from './config.js';
import { NeedsHelp } from './runners/errors.js';
import type { Repo } from './runners/runner.js';

const run = promisify(execFile);
const BRANCH = 'creusa';
const MAX_FILES = 15_000;
const MAX_REPO_FILES = 5000;
const MAX_REPO_BYTES = 200 * 1024 * 1024;
/** Projetos que a equipe já entregou também podem continuar. */
const DELIVERED = 'entregas/';

/** Pasta entregue, na `main`. */
export const finalDir = (folder: string) => join(config.deliveriesDir, folder);
/** Onde a dev trabalha. Não tem `.git`: o índice fica no repositório, longe do agente. */
export const workDir = (folder: string) => join(config.deliveriesDir, '.trabalho', folder, 'dev1');

/** Nome livre para a pasta. Nunca aproveita uma que já existe. */
export function freeFolder(name: string): string {
  for (let i = 1; ; i++) {
    const folder = i === 1 ? name : `${name}-${i}`;
    if (!existsSync(finalDir(folder)) && !existsSync(join(config.deliveriesDir, '.trabalho', folder))) return folder;
  }
}

/* ---------- projetos que já existem ---------- */

/** Só para mostrar na tela. Para usar, `findRepo`. */
export const repoPath = (name: string) =>
  name.startsWith(DELIVERED) ? join(config.deliveriesDir, name.slice(DELIVERED.length)) : join(config.projectsDir, name);

/** Repositórios direto nas duas pastas. Links, worktrees e o próprio escritório ficam de fora. */
export async function listRepos(): Promise<string[]> {
  const own = dirname((await gitAt(join(office, '.git'), ['rev-parse', '--path-format=absolute', '--git-common-dir']).catch(() => join(office, '.git'))).trim());
  const inside = async (root: string, prefix: string) => {
    const names: string[] = [];
    for (const e of await readdir(root, { withFileTypes: true }).catch(() => [])) {
      if (!e.isDirectory() || e.name.startsWith('.') || join(root, e.name) === own) continue;
      if (await lstat(join(root, e.name, '.git')).then((s) => s.isDirectory(), () => false)) names.push(prefix + e.name);
    }
    return names.sort((a, b) => a.localeCompare(b));
  };
  return [...(await inside(config.projectsDir, '')), ...(await inside(config.deliveriesDir, DELIVERED))];
}

/** O nome só vale se estiver na lista: nenhum caminho vem de fora. */
async function findRepo(name: string): Promise<string | null> {
  if (!(await listRepos()).includes(name)) return null;
  const path = repoPath(name);
  return (await realpath(path).catch(() => '')) === path ? path : null;
}

/** Confere se dá para trabalhar no projeto e marca o ponto de partida. Não muda nada nele. */
export async function openRepo(name: string): Promise<{ base: string; folder: string; skipped: number }> {
  const dir = await findRepo(name);
  if (!dir) throw new BadRequestException('Não achei esse projeto na lista');
  const at = join(dir, '.git');
  const base = (await gitAt(at, ['rev-parse', '--verify', '--quiet', 'HEAD^{commit}']).catch(() => '')).trim();
  if (!base) throw new BadRequestException('Esse projeto ainda não tem nenhum commit');
  const files = (await gitAt(at, ['ls-tree', '-r', '-l', '-z', base])).split('\0').filter(Boolean);
  const bytes = files.reduce((sum, f) => sum + (Number(f.split('\t')[0]!.trim().split(/\s+/)[3]) || 0), 0);
  if (!files.length) throw new BadRequestException('Esse projeto ainda não tem nenhum arquivo salvo no Git');
  if (files.length > MAX_REPO_FILES || bytes > MAX_REPO_BYTES)
    throw new BadRequestException(`Projeto grande demais: ${files.length} arquivos e ${Math.round(bytes / 1024 / 1024)} MB. O limite é ${MAX_REPO_FILES} arquivos e 200 MB`);
  const dirty = (await gitAt(at, ['status', '--porcelain', '-z', '--no-renames', '--untracked-files=all', '--ignore-submodules=all'], { tree: dir, off: await filters(at) })).split('\0').filter(Boolean);
  const slug = basename(name).replace(/[^A-Za-z0-9._-]+/g, '-');
  return { base, folder: freeFolder(`.repos/${slug}`), skipped: dirty.length };
}

/** Filtros são programas que o repositório manda o Git rodar. Vazio desliga. */
async function filters(gitDir: string): Promise<[string, string][]> {
  const keys = await gitAt(gitDir, ['config', '--includes', '-z', '--name-only', '--get-regexp', '^filter\\..*\\.(clean|smudge|process|required)$']).catch(() => '');
  return [...new Set(keys.split('\0').filter(Boolean))].map((key) => [key, key.endsWith('.required') ? 'false' : '']);
}

const SECRET = [/^\.env/i, /\.(pem|key)$/i, /^id_(rsa|ed25519)/i];
/** Nome com cara de segredo. O agente não vê nem mexe. */
export const isSecret = (path: string) =>
  !/(^|\/)\.env\.example$/i.test(path) && path.split('/').some((part) => SECRET.some((r) => r.test(part)));

/** Segredos, links e submódulos do último commit, no formato que o `update-index` lê de volta. */
async function protectedEntries(folder: string, ref = BRANCH): Promise<{ line: string; path: string }[]> {
  return (await git(folder, ['ls-tree', '-r', '-z', ref]))
    .split('\0')
    .filter(Boolean)
    .map((line) => ({ line, path: line.slice(line.indexOf('\t') + 1) }))
    .filter(({ line, path }) => /^(120000|160000)/.test(line) || isSecret(path));
}

/** Leva o trabalho aprovado para uma branch nova do projeto original. Não toca na branch aberta nem nos arquivos. */
export async function deliverToRepo(folder: string, repo: Repo): Promise<string> {
  const dir = await findRepo(repo.name);
  if (!dir) throw new NeedsHelp(`Não achei mais o projeto ${repo.name}`);
  const at = join(dir, '.git');
  await gitAt(at, ['cat-file', '-e', `${repo.base}^{commit}`]).catch(() => {
    throw new NeedsHelp(`O projeto ${repo.name} não tem mais o commit de onde a equipe partiu`);
  });
  const tip = (await git(folder, ['rev-parse', BRANCH])).trim();
  for (let i = 1; ; i++) {
    const branch = i === 1 ? repo.branch : `${repo.branch}-${i}`;
    const now = (await gitAt(at, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]).catch(() => '')).trim();
    if (now === tip) return branch; // já entregue antes de uma queda
    if (now) continue;
    await gitAt(at, ['fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--no-auto-maintenance', '--no-recurse-submodules', finalDir(folder), `refs/heads/${BRANCH}:refs/heads/${branch}`]);
    return branch;
  }
}

/* ---------- pasta de trabalho ---------- */

/** Deixa a pasta de trabalho igual ao último commit. Se esta execução já tinha gravado o dela, devolve o resumo. */
export async function prepare(folder: string, projectId: string, runId: string, repo: Repo | null): Promise<{ done: string | null; dir: string; hidden: string[] }> {
  await ensureRepo(folder, projectId, repo);
  const dir = workDir(folder);
  const last = await git(folder, ['log', '-1', '--format=%(trailers:key=Execucao,valueonly)%x00%b', BRANCH]);
  const [owner = '', body = ''] = last.split('\0');
  if (owner.trim() === runId) return { done: body.replace(/\n*Execucao: .*\s*$/, '').trim() || 'Pronto', dir, hidden: [] };
  await rm(dir, { recursive: true, force: true });
  await rm(indexFile(folder), { force: true });
  await mkdir(dir, { recursive: true });
  await git(folder, ['read-tree', BRANCH], dir);
  const kept = repo ? await protectedEntries(folder) : [];
  if (kept.length) await git(folder, ['update-index', '--force-remove', '-z', '--stdin'], dir, kept.map((k) => k.path + '\0').join(''));
  await git(folder, ['checkout-index', '-a', '-f', '-u'], dir);
  if (repo) {
    const { changed } = await stage(folder, dir, kept);
    if (changed.length) throw new NeedsHelp(`Não consegui copiar o projeto sem alterar arquivos: ${changed.slice(0, 5).join(', ')}`);
  }
  return { done: null, dir, hidden: kept.map((k) => k.path) };
}

/** Põe a pasta no índice, devolve os protegidos ao lugar e diz o que mudou. */
async function stage(folder: string, dir: string, kept: { line: string; path: string }[]): Promise<{ changed: string[] }> {
  if (kept.length) await git(folder, ['update-index', '--force-remove', '-z', '--stdin'], dir, kept.map((k) => k.path + '\0').join(''));
  // -f: um .gitignore do agente não pode esconder arquivo da conferência nem da entrega.
  await git(folder, ['add', '-A', '-f', '--', '.'], dir);
  if (kept.length) {
    const present = new Set((await git(folder, ['ls-files', '-z'], dir)).split('\0'));
    const touched = kept.find((k) => present.has(k.path));
    if (touched) throw new Error(`Arquivo protegido não pode mudar: ${touched.path}`);
    await git(folder, ['update-index', '-z', '--index-info'], dir, kept.map((k) => k.line + '\0').join(''));
  }
  return { changed: (await git(folder, ['diff-index', '--cached', '--name-only', '--no-renames', '-z', BRANCH], dir)).split('\0').filter(Boolean) };
}

/** Mandam na instalação: o que cada pacote pede, de onde vem e o que roda. */
const MANIFEST = /(^|\/)(package\.json|pnpm-workspace\.yaml|package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.npmrc|\.pnpmfile\.[cm]?js)$/;
export type Manifests = { before: Map<string, string>; after: Map<string, string>; changed: string[] };

/** Os manifestos do último commit. Links ficam de fora: o conteúdo deles é só um caminho. */
export async function savedManifests(folder: string): Promise<Map<string, string>> {
  const rows = (await git(folder, ['ls-tree', '-r', '-z', BRANCH])).split('\0').filter((row) => row.startsWith('100'));
  return contents(folder, rows.map((row) => row.slice(row.indexOf('\t') + 1)), BRANCH);
}

/** Os manifestos antes e depois do que está na pasta de trabalho, ainda sem commit. */
export async function workManifests(folder: string, isRepo: boolean): Promise<Manifests> {
  const dir = workDir(folder);
  await inspect(dir);
  const kept = isRepo ? await protectedEntries(folder) : [];
  const { changed } = await stage(folder, dir, kept);
  const hidden = new Set(kept.map((k) => k.path));
  const files = (await git(folder, ['ls-files', '-z'], dir)).split('\0').filter((f) => f && !hidden.has(f));
  return { before: await savedManifests(folder), after: await contents(folder, files, '', dir), changed: changed.filter((f) => MANIFEST.test(f)) };
}

async function contents(folder: string, files: string[], ref: string, tree?: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const file of files) if (MANIFEST.test(file)) found.set(file, await git(folder, ['cat-file', 'blob', `${ref}:${file}`], tree));
  return found;
}

/** Grava o que a dev fez, em um commit por execução. */
export async function commit(folder: string, input: { runId: string; title: string; summary: string; allowed: RegExp[]; lock: string | null; repo: Repo | null }): Promise<void> {
  const dir = workDir(folder);
  await inspect(dir);
  const { changed } = await stage(folder, dir, input.repo ? await protectedEntries(folder) : []);
  const outside = changed.filter((f) => f !== input.lock && (!input.allowed.some((r) => r.test(f)) || isSecret(f)));
  if (outside.length) throw new Error(`Mexeu fora do combinado: ${outside.slice(0, 5).join(', ')}`);
  const tree = (await git(folder, ['write-tree'], dir)).trim();
  if (!(await git(folder, ['ls-tree', tree])).trim()) throw new Error('Nenhum arquivo foi criado');
  if (!changed.length) return;
  const parent = (await git(folder, ['rev-parse', BRANCH])).trim();
  const message = `${input.title}\n\n${input.summary}\n\nExecucao: ${input.runId}`;
  const id = (await git(folder, ['commit-tree', tree, '-p', parent, '-m', message])).trim();
  await git(folder, ['update-ref', `refs/heads/${BRANCH}`, id, parent]);
}

/** Tudo o que mudou desde o começo do projeto. */
export async function changes(folder: string): Promise<Changes> {
  const rows = (await git(folder, ['diff', '--numstat', '-z', '--no-renames', '--no-ext-diff', '--no-textconv', 'main', BRANCH])).split('\0').filter(Boolean);
  const files = rows.map((row) => {
    const [added = '', removed = '', ...path] = row.split('\t');
    return { path: path.join('\t'), added: added === '-' ? null : Number(added), removed: removed === '-' ? null : Number(removed) };
  });
  return { total: files.length, files: files.slice(0, 100) };
}

/** O servidor gera os lockfiles: são enormes e não têm o que revisar. */
const NO_LOCKS = ['--', '.', ...['pnpm-lock.yaml', 'package-lock.json'].map((f) => `:(exclude,glob)**/${f}`)];

/** O diff inteiro ou, se passar do limite, a lista completa de arquivos. Protegidos nunca mudam, então nunca aparecem aqui. */
export async function diff(folder: string, maxBytes: number): Promise<string | { files: string[] }> {
  const text = await git(folder, ['diff', '--no-color', '--no-renames', '--no-ext-diff', '--no-textconv', 'main', BRANCH, ...NO_LOCKS]);
  if (Buffer.byteLength(text) <= maxBytes) return text;
  return { files: (await git(folder, ['diff', '--name-only', '-z', '--no-renames', '--no-ext-diff', 'main', BRANCH, ...NO_LOCKS])).split('\0').filter(Boolean) };
}

/* ---------- cópias para testar ---------- */

const testsDir = () => join(config.deliveriesDir, '.trabalho', '.testes');
/** Pacotes já baixados. Só o container que instala enxerga. */
export const packageCache = () => join(config.deliveriesDir, '.trabalho', '.pacotes');
export const clearTests = (runId = '') => rm(join(testsDir(), runId), { recursive: true, force: true });

/** Pasta descartável desta execução, com estes arquivos. */
export async function scratch(runId: string, name: string, files: Record<string, string>): Promise<string> {
  const dir = join(testsDir(), runId, name);
  await rm(dir, { recursive: true, force: true });
  await mkdir(dir, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    await mkdir(dirname(join(dir, file)), { recursive: true });
    await writeFile(join(dir, file), text);
  }
  return dir;
}

/** O trabalho atual ou o commit de partida, em uma pasta descartável, sem segredos, links nem submódulos. */
export async function testCopy(folder: string, runId: string, which: 'atual' | 'base') {
  const dir = join(testsDir(), runId, which);
  const index = join(testsDir(), runId, `${which}.index`);
  const at = join(finalDir(folder), '.git');
  const ref = which === 'atual' ? BRANCH : 'main';
  await mkdir(dir, { recursive: true });
  await gitAt(at, ['read-tree', ref], { tree: dir, index });
  const kept = await protectedEntries(folder, ref);
  if (kept.length) await gitAt(at, ['update-index', '--force-remove', '-z', '--stdin'], { tree: dir, index, stdin: kept.map((k) => k.path + '\0').join('') });
  const files = (await gitAt(at, ['ls-files', '-z'], { tree: dir, index })).split('\0').filter(Boolean);
  return {
    dir,
    files,
    /** Põe na pasta só estes arquivos, ou todos. */
    write: (only?: string[]) =>
      gitAt(at, ['checkout-index', '-f', ...(only ? ['-z', '--stdin'] : ['-a'])], { tree: dir, index, stdin: only?.map((f) => f + '\0').join('') }),
  };
}

/* ---------- entrega ---------- */

const quoted = (path: string) => `'${path.replaceAll("'", `'\\''`)}'`;
/** Como ligar um projeto novo com pacotes. A equipe nunca roda: isso é com a Jessica. */
export function runCommand(folder: string): string | null {
  const dir = finalDir(folder);
  const has = (file: string) => existsSync(join(dir, file));
  if (!has('package.json') || !has('pnpm-lock.yaml')) return null;
  return [
    `cd ${quoted(dir)}`,
    ...(has('.env.example') ? ['cp -n .env.example .env'] : []),
    ...(has('docker-compose.yml') ? ['docker compose up -d'] : []),
    'pnpm install', 'pnpm dev',
  ].join(' && ');
}

/** Leva o trabalho aprovado para a `main`. Repetir não muda nada. */
export async function deliver(folder: string): Promise<string> {
  const dir = finalDir(folder);
  if ((await git(folder, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim() !== 'main')
    throw new NeedsHelp(`A pasta ${dir} está em outra branch. Volte para a main antes da entrega`);
  // Queda no meio do merge anterior: volta ao ponto de partida antes de tentar de novo.
  if (existsSync(join(dir, '.git', 'MERGE_HEAD'))) await git(folder, ['merge', '--abort'], dir);
  if ((await git(folder, ['status', '--porcelain'], dir)).trim())
    throw new NeedsHelp(`A pasta ${dir} tem mudanças que não são da equipe. Salve ou desfaça antes da entrega`);
  try {
    await git(folder, ['merge', '--no-ff', '-m', 'Entrega aprovada pela Jessica', BRANCH], dir);
  } catch (err) {
    await git(folder, ['merge', '--abort'], dir).catch(() => undefined);
    throw err;
  }
  return dir;
}

async function ensureRepo(folder: string, projectId: string, repo: Repo | null): Promise<void> {
  const dir = finalDir(folder);
  if (existsSync(dir)) {
    const owner = await git(folder, ['config', '--local', '--get', 'office.project']).catch(() => '');
    if (owner.trim() !== projectId) throw new NeedsHelp(`A pasta ${dir} já existe e não é deste projeto`);
    return;
  }
  // Monta ao lado e só então dá o nome definitivo: uma queda não deixa pasta pela metade.
  const draft = join('.trabalho', `.novo-${projectId}`);
  await rm(finalDir(draft), { recursive: true, force: true });
  await mkdir(finalDir(draft), { recursive: true });
  await git(draft, ['init', '-q', '-b', 'main', '.'], finalDir(draft));
  await git(draft, ['config', '--local', 'office.project', projectId]);
  if (repo) {
    const source = await findRepo(repo.name);
    if (!source) throw new NeedsHelp(`Não achei mais o projeto ${repo.name}`);
    await git(draft, ['fetch', '--quiet', '--no-tags', '--update-shallow', '--no-auto-maintenance', '--no-recurse-submodules', source, repo.base]);
    await git(draft, ['update-ref', 'refs/heads/main', repo.base]);
  } else await git(draft, ['commit', '-q', '--allow-empty', '-m', 'Início do projeto'], finalDir(draft));
  await git(draft, ['branch', BRANCH, 'main']);
  await mkdir(dirname(dir), { recursive: true });
  await rename(finalDir(draft), dir);
}

/** O conteúdo veio de um agente: um `.git` ou um link plantado ali faria o Git do servidor obedecer a ele. */
async function inspect(root: string): Promise<void> {
  await access(root);
  let count = 0;
  const walk = async (dir: string): Promise<void> => {
    for (const e of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, e.name);
      if (e.name.toLowerCase() === '.git' || !(e.isFile() || e.isDirectory())) throw new Error(`Arquivo não permitido: ${relative(root, path)}`);
      if (++count > MAX_FILES) throw new Error('Arquivos demais');
      if (e.isDirectory()) await walk(path);
    }
  };
  await walk(root);
}

const indexFile = (folder: string) => join(finalDir(folder), '.git', 'office-dev1.index');

function git(folder: string, args: string[], tree?: string, stdin?: string): Promise<string> {
  return gitAt(join(finalDir(folder), '.git'), args, { tree, stdin, index: tree === workDir(folder) ? indexFile(folder) : undefined });
}

async function gitAt(gitDir: string, args: string[], { tree, stdin, index, off = [] }: { tree?: string; stdin?: string; index?: string; off?: [string, string][] } = {}): Promise<string> {
  const running = run('git', [`--git-dir=${gitDir}`, ...(tree ? [`--work-tree=${tree}`] : []), ...args], {
    cwd: tree,
    maxBuffer: 64 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      LC_ALL: 'C.UTF-8',
      ...(index ? { GIT_INDEX_FILE: index } : {}),
      // Só olhar um projeto não pode reescrever o índice dele.
      GIT_OPTIONAL_LOCKS: '0',
      // Nada da configuração da máquina, nenhum hook e nenhum programa configurado no repositório para vigiar arquivos.
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      ...settings([['core.hooksPath', '/dev/null'], ['core.fsmonitor', 'false'], ...off]),
      GIT_AUTHOR_NAME: 'Escritório da Jesga', GIT_AUTHOR_EMAIL: 'equipe@escritorio.invalid',
      GIT_COMMITTER_NAME: 'Escritório da Jesga', GIT_COMMITTER_EMAIL: 'equipe@escritorio.invalid',
    },
  });
  running.child.stdin?.on('error', () => undefined);
  running.child.stdin?.end(stdin);
  return (await running).stdout;
}

const settings = (list: [string, string][]) =>
  Object.fromEntries([['GIT_CONFIG_COUNT', String(list.length)], ...list.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])]);
