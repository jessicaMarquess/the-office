// No lugar do container: mesmo protocolo, sem IA e sem gasto.
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { text } from 'node:stream/consumers';

const input = JSON.parse(await text(process.stdin));
const modo = JSON.parse(process.env.MODO ?? '{}');
const say = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const etapa = input.schema.properties.tasks ? 'plano' : input.schema.properties.issues ? 'revisao' : input.schema.properties.guide ? 'design' : 'codigo';
const plano = etapa === 'plano';
const refs = process.env.REFERENCES_DIR;
const anexos = refs ? readdirSync(refs).sort().map((name) => ({
  name, base64: readFileSync(`${refs}/${name}`, 'base64'),
})) : [];
if (process.env.DIARIO) appendFileSync(process.env.DIARIO, JSON.stringify({ plano, etapa, prompt: input.prompt, system: input.system, biblioteca: process.env.LIBRARY_DIR ? readdirSync(process.env.LIBRARY_DIR + '/node_modules') : null, refs, anexos, references: input.references, budget: input.maxBudgetUsd, pid: process.pid, tools: input.tools, arquivos: ['nenhuma', 'referencias'].includes(input.tools) ? [] : readdirSync('.') }) + '\n');

if (plano) {
  await new Promise((r) => setTimeout(r, modo.demoraPlano ?? 0));
  say({ type: 'result', ok: true, costUsd: 0.1, output: {
    name: 'landing-teste', summary: 'Uma página',
    ...(anexos.length ? { attachmentNotes: anexos.map(({ name }) => name + ' detalhe'.repeat(30)) } : {}),
    ...(modo.pacotes ? { packages: (input.prompt.includes('tentativa anterior') && modo.pacotes2 || modo.pacotes).map((name) => ({ name, reason: 'Precisa' })), nextSteps: ['Login'] } : {}),
    tasks: modo.tarefas ?? [{ key: 'pagina', agent: modo.dev2 ? 'dev2' : 'dev1', title: 'Página', acceptance: ['abre'], paths: modo.paths ?? ['index.html', 'css/**'] }],
  } });
} else if (etapa === 'design') say({ type: 'result', ok: true, costUsd: 0.05, output: { summary: 'Verde', guide: 'GUIA: use verde #0a5' } });
else if (etapa === 'revisao') {
  // Reprova enquanto o diff não tiver o que ela pede.
  const falta = modo.exige && !input.prompt.includes(modo.exige);
  say({ type: 'result', ok: true, costUsd: 0.03, output: { issues: falta ? [{ file: 'index.html', problem: 'Falta o rodapé', fix: 'Criar o rodapé' }] : [] } });
} else if (modo.orcamento) say({ type: 'result', ok: false, reason: 'orcamento', message: 'limite', costUsd: 0.75 });
else {
  mkdirSync('css', { recursive: true });
  const antes = existsSync('index.html') ? readFileSync('index.html', 'utf8') : '';
  if (!modo.semIndex) writeFileSync('index.html', antes + '<h1>Olá</h1>\n');
  writeFileSync('css/site.css', 'h1{color:red}');
  if (modo.ignora) { writeFileSync('css/.gitignore', 'extra.css'); writeFileSync('css/extra.css', 'x'); }
  if (modo.cria) writeFileSync(modo.cria, 'x');
  // Cada volta usa o próximo conjunto de arquivos; o último se repete.
  if (modo.voltas) {
    const n = readFileSync(process.env.DIARIO, 'utf8').split('\n').filter((l) => l.includes('"etapa":"codigo"')).length;
    for (const [f, c] of Object.entries(modo.voltas[Math.min(n, modo.voltas.length) - 1])) { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, c); }
  }
  if (modo.fora) writeFileSync('fora.txt', 'x');
  if (modo.git) { mkdirSync('css/.git', { recursive: true }); writeFileSync('css/.git/config', '[core]\nfsmonitor = touch /tmp/nao'); }
  say({ type: 'tool', tool: 'Write', file: 'index.html' });
  await new Promise((r) => setTimeout(r, modo.demora ?? 20));
  say({ type: 'result', ok: true, costUsd: 0.2, output: { summary: 'Fiz a página' } });
}
