import { lstat, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { NewPackage } from '@office/contracts';
import { z } from 'zod';
import { type Manifests, scratch, workDir, workManifests } from '../workspace.js';
import { NeedsHelp } from './errors.js';
import { reason, runStep } from './sandbox.js';

/** O servidor não aceitou o que a dev escreveu: ela ainda pode corrigir, sem perder o trabalho. */
export class Refused extends Error {}

export const PNPM_LOCK = 'pnpm-lock.yaml';
export const NPM_LOCK = 'package-lock.json';
const LOCK = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?)$/;
const CONTROL = /(^|\/)(\.npmrc|\.pnpmfile\.[cm]?js)$/;
const MAX_LOCK = 20 * 1024 * 1024;

const FIELDS = ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies'] as const;
/** Mudam de onde os pacotes vêm, a versão deles ou o próprio instalador. */
const FORBIDDEN = ['pnpm', 'overrides', 'resolutions', 'packageManager', 'devEngines', 'bundleDependencies', 'bundledDependencies', 'workspaces'];
/** O instalador roda estes sozinho. */
const HOOK = /^(pnpm:devPreinstall|(pre|post)?install|(pre|post)?prepare|prepublish)$/;
const Json = z.record(z.string(), z.unknown());
const Strings = z.record(z.string(), z.string());

const isPackage = (path: string) => /(^|\/)package\.json$/.test(path);
const isWorkspace = (path: string) => /(^|\/)pnpm-workspace\.yaml$/.test(path);
const parse = (text: string | undefined) => {
  try {
    return Json.parse(JSON.parse(text ?? '{}'));
  } catch {
    return null;
  }
};
const strings = (value: unknown) => Strings.safeParse(value ?? {}).data;

/** Nome de cada dependência que já está no projeto, com as versões escritas nele. */
export function knownPackages(files: Map<string, string>): Map<string, Set<string>> {
  const known = new Map<string, Set<string>>();
  for (const [path, text] of files)
    if (isPackage(path))
      for (const field of FIELDS)
        for (const [name, spec] of Object.entries(strings(parse(text)?.[field]) ?? {})) known.set(name, (known.get(name) ?? new Set()).add(spec));
  return known;
}

const typesOf = (name: string) => '@types/' + name.replace(/^@/, '').replace('/', '__');
/** Faixa de versão do registro. Endereço, pasta, apelido e arquivo ficam de fora. */
const fromRegistry = (spec: string) => /^[\dv^~<>=*]/.test(spec) && !/[:/\\]|\.(tgz|tar(\.gz)?)$/i.test(spec);

const isFolder = (item: string) => /^(['"]?)!?[\w@.*/-]+\1$/.test(item.trim()) && !item.includes('..');

/** O `pnpm-workspace.yaml` sem a lista de pastas: o que sobrar não pode mudar. */
function settings(yaml = ''): string {
  let list = false;
  return yaml
    .split('\n')
    .filter((line) => {
      if (/^\s*(#.*)?$/.test(line)) return false;
      if (/^packages:\s*$/.test(line)) return !(list = true);
      const inline = /^packages:\s*\[(.*)\]\s*$/.exec(line)?.[1];
      if (inline !== undefined && inline.split(',').every(isFolder)) return (list = false);
      const item = /^\s*-\s+(.*)$/.exec(line)?.[1];
      if (list && item !== undefined && isFolder(item)) return false;
      list = false;
      return true;
    })
    .join('\n');
}

/** Tudo o que impede gerar o lockfile. Lista vazia: pode instalar. */
export function problems({ before, after, changed }: Manifests, approved: NewPackage[]): string[] {
  const found: string[] = [];
  const known = knownPackages(before);
  const allowed = new Map(approved.map((p) => [p.name, p.version]));
  const types = new Set(approved.map((p) => typesOf(p.name)));
  const local = new Set([...after].filter(([path]) => isPackage(path)).map(([, text]) => parse(text)?.name));
  for (const path of changed) {
    if (LOCK.test(path)) found.push(`${path}: o lockfile é gerado pelo servidor. Não crie nem altere`);
    if (CONTROL.test(path)) found.push(`${path}: este arquivo manda no instalador e não pode mudar`);
    if (isWorkspace(path) && settings(before.get(path)) !== settings(after.get(path)))
      found.push(`${path}: só a lista "packages" pode mudar, com uma pasta por linha, no formato "  - apps/*"`);
    const text = after.get(path);
    if (!isPackage(path) || text === undefined) continue;
    const now = parse(text);
    if (!now) {
      found.push(`${path}: não é um JSON válido`);
      continue;
    }
    const old = parse(before.get(path)) ?? {};
    for (const key of FORBIDDEN)
      if (JSON.stringify(now[key]) !== JSON.stringify(old[key])) found.push(`${path}: o campo "${key}" não pode ser criado nem alterado`);
    const scripts = strings(now.scripts);
    if (!scripts) found.push(`${path}: "scripts" precisa ter só textos`);
    for (const [name, script] of Object.entries(scripts ?? {}))
      if (HOOK.test(name) && strings(old.scripts)?.[name] !== script) found.push(`${path}: o script "${name}" roda sozinho na instalação e não é permitido`);
    for (const field of FIELDS) {
      const list = strings(now[field]);
      if (!list) found.push(`${path}: "${field}" precisa ter só textos`);
      const had = strings(old[field]) ?? {};
      for (const [name, spec] of Object.entries(list ?? {})) {
        if (had[name] === spec) continue;
        // Já usado em outra parte do projeto. Endereço e pasta não: ali podem apontar para outro lugar.
        if (known.get(name)?.has(spec) && (fromRegistry(spec) || spec.startsWith('catalog:'))) continue;
        if (spec.startsWith('workspace:') && local.has(name)) continue;
        const version = allowed.get(name);
        if (!version && !types.has(name) && !(field === 'peerDependencies' && known.has(name)))
          found.push(known.has(name) ? `${path}: a versão de ${name} não pode mudar` : `${path}: ${name} não está nos pacotes aprovados`);
        else if (!fromRegistry(spec)) found.push(`${path}: ${name} precisa vir do registro do npm, e não de "${spec.slice(0, 80)}"`);
        else if (version && field !== 'peerDependencies' && spec !== version) found.push(`${path}: use ${name} na versão aprovada, "${version}", sem ^ nem ~`);
      }
    }
  }
  return found;
}

/** O que, se mudar, pede um lockfile novo. */
const signature = (files: Map<string, string>) =>
  JSON.stringify(
    [...files].filter(([path]) => isPackage(path) || isWorkspace(path)).sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([path, text]) => (isWorkspace(path) ? [path, text] : [path, parse(text)?.name, parse(text)?.version, ...FIELDS.map((f) => parse(text)?.[f])])),
  );

/** Linhas do lockfile que buscam pacote fora do registro do npm. */
const strange = (lock: string) =>
  lock.split('\n').filter((line) => {
    const url = /(?:tarball:\s*|"resolved":\s*)["']?([^"',}\s]+)/.exec(line)?.[1];
    return (url && /^[a-z+]+:|^git@/i.test(url) && !url.startsWith('https://registry.npmjs.org/')) || /type: git\b|\brepo: /.test(line);
  });

/**
 * Depois que a dev termina e antes do commit: confere os manifestos e, se as dependências mudaram, gera o lockfile
 * na pasta de trabalho. Devolve o nome dele. O container com internet só recebe manifestos.
 */
export async function lockDependencies(folder: string, input: { runId: string; isNew: boolean; packages: NewPackage[]; onInstall: () => Promise<void> }, signal: AbortSignal): Promise<string | null> {
  const manifests = await workManifests(folder, !input.isNew);
  const { before, after } = manifests;
  const wrong = problems(manifests, input.packages);
  if (wrong.length) throw new Refused(wrong.slice(0, 12).map((p) => `- ${p}`).join('\n'));
  if (!after.has('package.json') || signature(before) === signature(after)) return null;
  const lock = after.has(PNPM_LOCK) ? PNPM_LOCK : after.has(NPM_LOCK) ? NPM_LOCK : input.isNew ? PNPM_LOCK : null;
  if (!lock) return null;
  await input.onInstall();
  const only = [...after].filter(([path]) => isPackage(path) || path === 'pnpm-workspace.yaml' || path === lock);
  const dir = await scratch(input.runId, 'lockfile', Object.fromEntries(only));
  const { ok, output } = await runStep(dir, {
    name: 'lockfile', install: true,
    args: lock === PNPM_LOCK
      ? ['pnpm', 'install', '--lockfile-only', '--ignore-scripts', '--ignore-pnpmfile', '--no-frozen-lockfile', '--store-dir', '/pacotes/pnpm']
      : ['npm', 'install', '--package-lock-only', '--ignore-scripts', '--no-audit', '--no-fund', '--cache', '/pacotes/npm'],
  }, input.runId, signal);
  if (!ok) throw new Refused(`- As dependências não combinam: ${reason(output)}\n${output.slice(-1000)}`);
  const made = join(dir, lock);
  const info = await lstat(made);
  if (!info.isFile() || info.size > MAX_LOCK) throw new Error('O lockfile gerado não é um arquivo comum');
  const text = await readFile(made, 'utf8');
  const old = new Set(strange(before.get(lock) ?? ''));
  const other = strange(text).find((line) => !old.has(line));
  if (other) throw new Refused(`- Um pacote puxa outro de fora do registro do npm: ${other.trim().slice(0, 200)}`);
  await writeFile(join(workDir(folder), lock), text);
  return lock;
}

/** A versão que combina de cada pacote. `null`: não existe no npm. `INCOMPATIBLE`: existe, mas nenhuma serve aqui. */
export const INCOMPATIBLE = 'incompativel';
export async function findVersions(runId: string, names: string[], known: Map<string, Set<string>>, signal: AbortSignal): Promise<Map<string, string | null>> {
  const fixed = Object.fromEntries([...known].map(([name, specs]) => [name, [...specs][0]!]));
  const dir = await scratch(runId, 'versoes', {});
  const { ok, output } = await runStep(dir, { name: 'versões', install: true, args: ['node', '/app/src/versions.ts', JSON.stringify({ names, fixed })] }, runId, signal);
  // Falta de internet não é erro da Neuza: refazer o plano só gastaria de novo.
  if (!ok) throw new NeedsHelp(`Não consegui consultar as versões no npm. Confira a internet e, se você atualizou o escritório agora, rode pnpm agentes:ligar. ${reason(output).slice(0, 300)}`);
  return new Map(Object.entries(z.record(z.string(), z.string().max(60).nullable()).parse(JSON.parse(output.split('\n').at(-1)!))));
}

/** Os pacotes aprovados, instalados sem rodar nada deles, para a dev consultar tipos e exemplos. */
export async function library(runId: string, packages: NewPackage[], signal: AbortSignal): Promise<string> {
  const dependencies = Object.fromEntries(packages.map((p) => [p.name, p.version ?? '*']));
  const dir = await scratch(runId, 'pacotes', { 'package.json': JSON.stringify({ private: true, dependencies }) });
  const { ok, output } = await runStep(dir, {
    name: 'pacotes', install: true,
    // Tudo em pastas de verdade: a busca do agente não segue os links do pnpm.
    args: ['npm', 'install', '--ignore-scripts', '--legacy-peer-deps', '--no-package-lock', '--no-audit', '--no-fund', '--no-bin-links', '--cache', '/pacotes/npm'],
  }, runId, signal);
  if (!ok) throw new NeedsHelp(`Não consegui baixar os pacotes aprovados: ${reason(output).slice(0, 300)}`);
  return dir;
}
