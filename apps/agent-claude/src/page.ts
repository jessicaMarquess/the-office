// Confere uma página estática sem abrir navegador: index.html, caminhos locais e sintaxe do JavaScript.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';

const root = process.cwd();
const problems: string[] = [];
const temp = mkdtempSync(join(tmpdir(), 'js-'));
const files = readdirSync(root, { recursive: true, withFileTypes: true })
  .filter((e) => e.isFile())
  .map((e) => relative(root, join(e.parentPath, e.name)))
  .filter((f) => !/(^|\/)(node_modules|\.git)\//.test(f));

if (!files.includes('index.html')) problems.push('Falta o index.html na raiz');

for (const file of files.filter((f) => /\.html?$/i.test(f))) {
  const html = readFileSync(join(root, file), 'utf8').replace(/<!--[\s\S]*?-->/g, '');
  let count = 0;
  for (const [, attributes = '', code = ''] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
    count++;
    const { src, type = '' } = read(attributes);
    // Outros tipos, como JSON e modelos, não rodam.
    if (src === undefined && /^(|module|(text|application)\/javascript)$/i.test(type.trim())) checkScript(`${file}, script ${count}`, code, type.trim().toLowerCase() === 'module');
  }
  // O texto dentro do script não é marcação.
  const markup = html.replace(/(<script\b[^>]*>)[\s\S]*?<\/script>/gi, '$1');
  const values = [...markup.matchAll(/<[a-z][^>"']*(?:"[^"]*"[^>"']*|'[^']*'[^>"']*)*>/gi)].flatMap(([tag]) => {
    const { href, src } = read(tag);
    return [href, src].filter((v) => v !== undefined);
  });
  for (const value of values) {
    if (!value.trim() || /^(#|\/\/|[a-z][a-z0-9+.-]*:)|[{}]/i.test(value.trim())) continue;
    const path = decode(value.trim().replace(/[?#].*$/, ''));
    const target = path.startsWith('/') ? join(root, path) : resolve(root, dirname(file), path);
    const inside = target === root || target.startsWith(root + '/');
    const found = inside && existsSync(target) && (statSync(target).isFile() || existsSync(join(target, 'index.html')));
    if (!found) problems.push(`${file}: não achei ${value}`);
  }
}

for (const file of files.filter((f) => /\.m?js$/i.test(f))) checkScript(file, readFileSync(join(root, file), 'utf8'), /\.mjs$/i.test(file) || undefined);

/** Sem saber o tipo, vale se passar como script comum ou como módulo: quem decide é o <script>. */
function checkScript(name: string, code: string, module?: boolean): void {
  const check = (ext: string) => {
    const copy = join(temp, 'linha' + ext);
    writeFileSync(copy, code);
    return spawnSync(process.execPath, ['--check', copy], { encoding: 'utf8' });
  };
  const first = check(module ? '.mjs' : '.cjs');
  if (first.status === 0 || (module === undefined && check('.mjs').status === 0)) return;
  problems.push(`${name}: ${first.stderr.replaceAll(join(temp, 'linha'), 'linha').split('\n').filter((l) => l.trim() && !/^\s+at |^Node\.js/.test(l)).join(' ')}`);
}

/** Atributos de uma marca, com ou sem aspas. O primeiro repetido vale, como no navegador. */
function read(tag: string): Record<string, string | undefined> {
  const found: Record<string, string | undefined> = {};
  for (const [, name = '', a, b, c] of tag.matchAll(/([^\s=>"'\/<]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) found[name.toLowerCase()] ??= a ?? b ?? c;
  return found;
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
