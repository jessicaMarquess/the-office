// No lugar do container: mesmo protocolo, sem IA e sem gasto.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { text } from 'node:stream/consumers';

const input = JSON.parse(await text(process.stdin));
const modo = JSON.parse(process.env.MODO ?? '{}');
const say = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const plano = input.tools !== 'arquivos';
if (process.env.DIARIO) appendFileSync(process.env.DIARIO, JSON.stringify({ plano, budget: input.maxBudgetUsd, pid: process.pid, tools: input.tools, arquivos: input.tools === 'nenhuma' ? [] : readdirSync('.') }) + '\n');

if (plano) {
  await new Promise((r) => setTimeout(r, modo.demoraPlano ?? 0));
  say({ type: 'result', ok: true, costUsd: 0.1, output: {
    name: 'landing-teste', summary: 'Uma página',
    tasks: [{ key: 'pagina', agent: modo.dev2 ? 'dev2' : 'dev1', title: 'Página', acceptance: ['abre'], paths: modo.paths ?? ['index.html', 'css/**'] }],
  } });
} else if (modo.orcamento) say({ type: 'result', ok: false, reason: 'orcamento', message: 'limite', costUsd: 0.75 });
else {
  mkdirSync('css', { recursive: true });
  const antes = existsSync('index.html') ? readFileSync('index.html', 'utf8') : '';
  writeFileSync('index.html', antes + '<h1>Olá</h1>\n');
  writeFileSync('css/site.css', 'h1{color:red}');
  if (modo.ignora) { writeFileSync('css/.gitignore', 'extra.css'); writeFileSync('css/extra.css', 'x'); }
  if (modo.cria) writeFileSync(modo.cria, 'x');
  if (modo.fora) writeFileSync('fora.txt', 'x');
  if (modo.git) { mkdirSync('css/.git', { recursive: true }); writeFileSync('css/.git/config', '[core]\nfsmonitor = touch /tmp/nao'); }
  say({ type: 'tool', tool: 'Write', file: 'index.html' });
  await new Promise((r) => setTimeout(r, modo.demora ?? 20));
  say({ type: 'result', ok: true, costUsd: 0.2, output: { summary: 'Fiz a página' } });
}
