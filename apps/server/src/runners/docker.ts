import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { config } from '../config.js';

export const docker = promisify(execFile);
const LABEL = 'escritorio.entregas';

/** As travas de todo container que mexe com conteúdo de agente ou de projeto. */
export const locked = (name: string, memory: string) => [
  'run', '--rm', '-i', '--init', '--name', name, '--label', `${LABEL}=${config.deliveriesDir}`,
  '--user', `${process.getuid?.() ?? 1000}:${process.getgid?.() ?? 1000}`,
  '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--read-only', '--tmpfs', '/tmp:rw,nosuid,nodev,size=256m,mode=1777',
  '--memory', memory, '--cpus', '2', '--pids-limit', '256',
];

export const removeContainer = (name: string) => docker('docker', ['rm', '-f', name]).then(() => undefined, () => undefined);

/** Ao ligar: containers deste escritório que sobraram de uma queda. */
export async function clearContainers(): Promise<void> {
  const { stdout } = await docker('docker', ['ps', '-aq', '--filter', `label=${LABEL}=${config.deliveriesDir}`]);
  const ids = stdout.split('\n').filter(Boolean);
  if (ids.length) await docker('docker', ['rm', '-f', ...ids]);
}
