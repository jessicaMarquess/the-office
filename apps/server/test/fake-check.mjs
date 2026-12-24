// No lugar do container de teste: mesmo comando, na pasta da cópia, sem Docker e sem baixar pacotes.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (process.env.DEMORA_LOCK && args.includes('--lockfile-only')) await new Promise((r) => setTimeout(r, Number(process.env.DEMORA_LOCK)));
if (args[1] === '/app/src/versions.ts') {
  const { names } = JSON.parse(args[2]);
  console.log(JSON.stringify(Object.fromEntries(names.map((n) => [n, n.startsWith('nao-existe') ? null : n.startsWith('nao-combina') ? 'incompativel' : '1.2.3']))));
  process.exit(0);
}
if (args.includes('--lockfile-only') || args.includes('--package-lock-only')) {
  if (existsSync('src') || existsSync('.npmrc')) throw new Error('quem gera o lockfile não pode ver o código');
  writeFileSync(args[0] === 'pnpm' ? 'pnpm-lock.yaml' : 'package-lock.json', process.env.LOCK ?? 'gerado para ' + readFileSync('package.json', 'utf8'));
  process.exit(0);
}
if (args.includes('--no-package-lock')) {
  for (const n of Object.keys(JSON.parse(readFileSync('package.json', 'utf8')).dependencies)) mkdirSync('node_modules/' + n, { recursive: true });
  process.exit(0);
}
if (args.includes('ci') || args.includes('install')) {
  if (existsSync('src') || existsSync('.npmrc')) throw new Error('a instalação não pode ver o código');
  process.exit(readFileSync(existsSync('pnpm-lock.yaml') ? 'pnpm-lock.yaml' : 'package-lock.json', 'utf8').includes('QUEBRADO') ? 1 : 0);
}
const [file, ...rest] = args.map((a) => (a === '/app/src/page.ts' ? fileURLToPath(new URL('../../agent-claude/src/page.ts', import.meta.url)) : a));
process.exit(spawnSync(file, rest, { stdio: 'inherit' }).status ?? 1);
