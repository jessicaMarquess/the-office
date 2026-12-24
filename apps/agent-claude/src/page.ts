// Confere uma página estática sem abrir navegador: index.html, caminhos locais e sintaxe do JavaScript.
import { spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, relative, resolve } from 'node:path';

const root = process.cwd();
const problems: string[] = [];
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(root, join(e.parentPath, e.name)))
  .filter((f) => !/(^|\/)(node_modules|\.git)\//.test(f));

if (!files.includes('index.html')) problems.push('Falta o index.html na raiz');

for (const file of files.filter((f) => /\.html?$/i.test(f))) {
  const html = readFileSync(join(root, file), 'utf8')
    .replace(/<!--[\s\S]*?-->/g, '')
    // O texto dentro do script não é marcação.
    .replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  for (const [, , value = ''] of html.matchAll(/\s(?:href|src)\s*=\s*(["'])(.*?)\1/gi)) {
    if (!value.trim() || /^(#|\/\/|[a-z][a-z0-9+.-]*:)|[{}]/i.test(value.trim())) continue;
    const path = decode(value.trim().replace(/[?#].*$/, ''));
    const target = path.startsWith('/') ? join(root, path) : resolve(root, dirname(file), path);
    const inside = target === root || target.startsWith(root + '/');
    const found = inside && existsSync(target) && (statSync(target).isFile() || existsSync(join(target, 'index.html')));
    if (!found) problems.push(`${file}: não achei ${value}`);
  }
}

const temp = mkdtempSync(join(tmpdir(), 'js-'));
for (const file of files.filter((f) => /\.m?js$/i.test(f))) {
  // O navegador decide pelo <script>; aqui vale se passar como script comum ou como módulo.
  const check = (ext: string) => {
    const copy = join(temp, 'arquivo' + ext);
    copyFileSync(join(root, file), copy);
    return spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
  };
  const first = check(extname(file).toLowerCase() === '.mjs' ? '.mjs' : '.cjs');
  if (first.status === 0 || check('.mjs').status === 0) continue;
  problems.push(`${file}: ${first.stderr.replaceAll(join(temp, 'arquivo.cjs'), 'linha').split('\n').filter((l) => l.trim() && !/^\s+at |^Node\.js/.test(l)).join(' ')}`);
}

function decode(path: string): string {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

for (const p of problems.slice(0, 30)) console.log(p.slice(0, 400));
process.exit(problems.length ? 1 : 0);
