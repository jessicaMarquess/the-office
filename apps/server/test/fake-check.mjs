// No lugar do container de teste: mesmo comando, na pasta da cópia, sem Docker e sem baixar pacotes.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.includes('ci') || args.includes('install')) {
  if (existsSync('src') || existsSync('.npmrc')) throw new Error('a instalação não pode ver o código');
  process.exit(existsSync('package-lock.json') ? 0 : 1);
}
const [file, ...rest] = args.map((a) => (a === '/app/src/page.ts' ? fileURLToPath(new URL('../../agent-claude/src/page.ts', import.meta.url)) : a));
process.exit(spawnSync(file, rest, { stdio: 'inherit' }).status ?? 1);
