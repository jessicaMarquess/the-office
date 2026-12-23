import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { access, mkdir, readdir, rename, rm } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';
import { config } from './config.js';
import { NeedsHelp } from './runners/errors.js';

const run = promisify(execFile);
const BRANCH = 'creusa';
const MAX_FILES = 5000;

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

/** Deixa a pasta de trabalho igual ao último commit. Se esta execução já tinha gravado o dela, devolve o resumo. */
export async function prepare(folder: string, projectId: string, runId: string): Promise<{ done: string | null; dir: string }> {
  await ensureRepo(folder, projectId);
  const dir = workDir(folder);
  const last = await git(folder, ['log', '-1', '--format=%(trailers:key=Execucao,valueonly)%x00%b', BRANCH]);
  const [owner = '', body = ''] = last.split('\0');
  if (owner.trim() === runId) return { done: body.replace(/\n*Execucao: .*\s*$/, '').trim() || 'Pronto', dir };
  await rm(dir, { recursive: true, force: true });
  await rm(indexFile(folder), { force: true });
  await mkdir(dir, { recursive: true });
  await git(folder, ['read-tree', '--reset', '-u', BRANCH], dir);
  return { done: null, dir };
}

/** Grava o que a dev fez, em um commit por execução. */
export async function commit(folder: string, input: { runId: string; title: string; summary: string; allowed: RegExp[] }): Promise<void> {
  const dir = workDir(folder);
  await inspect(dir);
  // -f: um .gitignore do agente não pode esconder arquivo da conferência nem da entrega.
  await git(folder, ['add', '-A', '-f', '--', '.'], dir);
  const changed = (await git(folder, ['diff-index', '--cached', '--name-only', '-z', BRANCH], dir)).split('\0').filter(Boolean);
  const outside = changed.filter((f) => !input.allowed.some((r) => r.test(f)));
  if (outside.length) throw new Error(`Mexeu fora do combinado: ${outside.slice(0, 5).join(', ')}`);
  const tree = (await git(folder, ['write-tree'], dir)).trim();
  if (!(await git(folder, ['ls-tree', tree])).trim()) throw new Error('Nenhum arquivo foi criado');
  if (!changed.length) return;
  const parent = (await git(folder, ['rev-parse', BRANCH])).trim();
  const message = `${input.title}\n\n${input.summary}\n\nExecucao: ${input.runId}`;
  const id = (await git(folder, ['commit-tree', tree, '-p', parent, '-m', message])).trim();
  await git(folder, ['update-ref', `refs/heads/${BRANCH}`, id, parent]);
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

async function ensureRepo(folder: string, projectId: string): Promise<void> {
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
  await git(draft, ['commit', '-q', '--allow-empty', '-m', 'Início do projeto'], finalDir(draft));
  await git(draft, ['branch', BRANCH, 'main']);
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

async function git(folder: string, args: string[], tree?: string): Promise<string> {
  const { stdout } = await run('git', [`--git-dir=${join(finalDir(folder), '.git')}`, ...(tree ? [`--work-tree=${tree}`] : []), ...args], {
    cwd: tree,
    maxBuffer: 16 * 1024 * 1024,
    env: {
      PATH: process.env.PATH,
      LC_ALL: 'C.UTF-8',
      ...(tree === workDir(folder) ? { GIT_INDEX_FILE: indexFile(folder) } : {}),
      // Nada da configuração da máquina, e nenhum hook.
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.hooksPath',
      GIT_CONFIG_VALUE_0: '/dev/null',
      GIT_AUTHOR_NAME: 'Escritório da Jesga', GIT_AUTHOR_EMAIL: 'equipe@escritorio.invalid',
      GIT_COMMITTER_NAME: 'Escritório da Jesga', GIT_COMMITTER_EMAIL: 'equipe@escritorio.invalid',
    },
  });
  return stdout;
}
