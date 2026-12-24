import { mkdir } from 'node:fs/promises';
import { stripVTControlCharacters } from 'node:util';
import { config } from '../config.js';
import { packageCache } from '../workspace.js';
import { docker, locked, removeContainer } from './docker.js';
import { runChecks } from './tests/index.js';

/** `install`: tem internet, então nunca recebe código do projeto. */
export type Command = { name: string; install: boolean; args: string[] };
export type Outcome = { ok: boolean; output: string };

/** Roda um comando em um container descartável que só enxerga `dir`. */
export async function runStep(dir: string, step: Command, runId: string, signal: AbortSignal): Promise<Outcome> {
  signal.throwIfAborted();
  const name = `escritorio-testes-${runId}`;
  const cache = packageCache();
  if (step.install) await mkdir(cache, { recursive: true });
  if (!config.testCommand) await removeContainer(name);
  const [file, ...args] = config.testCommand ?? [
    'docker', ...locked(name, '4g'), '--workdir', '/trabalho',
    // Com internet, nenhum código do projeto roda. Com código do projeto, não há rede.
    '--network', step.install ? 'bridge' : 'none',
    '--mount', `type=bind,src=${dir},dst=/trabalho`,
    ...(step.install ? ['--mount', `type=bind,src=${cache},dst=/pacotes`] : []),
    '--env', 'CI=1', '--env', 'NO_COLOR=1', '--env', 'NEXT_TELEMETRY_DISABLED=1', '--env', 'ASTRO_TELEMETRY_DISABLED=1',
    // O Prisma 7 não usa este programa para gerar o cliente, mas tenta baixá-lo se não achar.
    '--env', 'PRISMA_SCHEMA_ENGINE_BINARY=/bin/true',
    '--env', 'npm_config_update_notifier=false', '--env', 'npm_config_manage_package_manager_versions=false', '--env', 'npm_config_package_manager_strict=false',
    config.agentImage,
  ];
  let result;
  try {
    ({ results: [result] } = await runChecks({ cwd: dir, commands: [{ name: step.name, file: file!, args: [...args, ...step.args] }], timeoutMs: config.testTimeoutMs, signal }));
  } finally {
    // Matar o cliente do Docker não para o container.
    if (!config.testCommand && (signal.aborted || !result || result.timedOut)) await removeContainer(name);
  }
  signal.throwIfAborted();
  if (!result) throw new Error('O comando não chegou a rodar');
  const output = stripVTControlCharacters(result.output).trim();
  // 125: o próprio Docker falhou. Não é culpa do projeto.
  if (!config.testCommand && result.exitCode === 125) throw new Error(`O Docker não rodou o comando: ${output.slice(-500)}`);
  const ok = result.exitCode === 0 && !result.timedOut;
  if (result.timedOut) return { ok, output: `${output}\nPassou do limite de ${Math.round(config.testTimeoutMs / 1000)} segundos` };
  return { ok, output: result.exitCode === 137 ? `${output}\nInterrompido: faltou memória` : output };
}

/** A linha que mais explica a falha. O npm e o pnpm terminam com um aviso genérico, que não ajuda. */
export function reason(output: string): string {
  const lines = output.split('\n').map((l) => l.trim()).filter((l) => l && !/ELIFECYCLE|^npm (error|warn)( |$)(code|path|workspace|location|command|A complete log|Lifecycle)/i.test(l));
  return lines.findLast((l) => /\b(errors?|failed|falhou|passou do limite|faltou memória)\b|✖|✗|ERR_PNPM/i.test(l)) ?? lines.at(-1) ?? 'Sem mensagem de erro';
}
