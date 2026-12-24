// Pergunta ao registro do npm quais pacotes existem e escolhe versões que combinam entre si.
// Roda no container com internet, sem nenhum código de projeto. Responde a versão, `null` (não existe) ou
// "incompativel" (nenhuma serve). Entrada: {"names": [], "fixed": {nome: versão do projeto}}.
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

type Semver = {
  satisfies(version: string, range: string): boolean;
  intersects(a: string, b: string): boolean;
  rcompare(a: string, b: string): number;
  lte(a: string, b: string): boolean;
  prerelease(version: string): unknown;
  major(version: string): number;
};
type Version = { peerDependenciesMeta?: Record<string, { optional?: boolean }>; peerDependencies?: Record<string, string>; engines?: { node?: string }; deprecated?: unknown };
type Doc = { 'dist-tags'?: Record<string, string>; versions?: Record<string, Version> };

const semver = createRequire(join(dirname(process.execPath), '../lib/node_modules/npm/package.json'))('semver') as Semver;
const registry = process.env.REGISTRY_URL ?? 'https://registry.npmjs.org';
const { names, fixed } = JSON.parse(process.argv[2]!) as { names: string[]; fixed: Record<string, string> };

/** Faixa que o semver não entende (`workspace:*`, por exemplo) não decide nada. */
const meets = (a: string, b: string) => {
  try {
    return semver.intersects(a, b);
  } catch {
    return true;
  }
};

const versions = new Map<string, Record<string, Version>>();
/** Da mais nova para a mais antiga: estáveis, sem aviso de abandono e que rodam neste Node. */
const options = new Map<string, string[]>();

async function load(name: string): Promise<void> {
  const res = await fetch(`${registry}/${name.replace('/', '%2f')}`, {
    headers: { accept: 'application/vnd.npm.install-v1+json' },
    signal: AbortSignal.timeout(30_000),
  });
  if (res.status === 404) return;
  if (!res.ok) throw new Error(`O npm respondeu ${res.status} para ${name}`);
  const doc = (await res.json()) as Doc;
  const latest = doc['dist-tags']?.latest;
  const all = doc.versions ?? {};
  if (!latest || !all[latest]) return;
  const good = Object.keys(all).filter((v) => {
    const { engines, deprecated, peerDependencies = {} } = all[v]!;
    return (
      !deprecated && !semver.prerelease(v) && semver.lte(v, latest) &&
      (!engines?.node || semver.satisfies(process.version, engines.node)) &&
      // Os tipos do Node seguem o Node que a equipe usa, não o mais novo.
      (name !== '@types/node' || semver.major(v) === semver.major(process.version)) &&
      Object.entries(peerDependencies).every(([peer, range]) => !fixed[peer] || meets(range, fixed[peer]))
    );
  });
  versions.set(name, all);
  options.set(name, good.sort(semver.rcompare));
}
await Promise.all(names.map(load));

const chosen = new Map([...options].filter(([, list]) => list.length).map(([name, list]) => [name, list[0]!]));
const peers = (name: string, version: string) => Object.entries(versions.get(name)![version]!.peerDependencies ?? {}).filter(([peer]) => chosen.has(peer));

/** Quando um pacote pede outro da lista em versão diferente, troca primeiro o que foi pedido e, se não der, quem pediu. */
function adjust(): boolean {
  for (const [name, version] of chosen)
    for (const [peer, range] of peers(name, version)) {
      if (semver.satisfies(chosen.get(peer)!, range)) continue;
      const asked = [...chosen].flatMap(([n, v]) => peers(n, v).filter(([p]) => p === peer).map(([, r]) => r));
      const other = options.get(peer)!.find((v) => asked.every((r) => semver.satisfies(v, r)));
      if (other) return !!chosen.set(peer, other);
      const older = options.get(name)!.find((v) => semver.lte(v, version) && v !== version && peers(name, v).every(([p, r]) => semver.satisfies(chosen.get(p)!, r)));
      if (older) return !!chosen.set(name, older);
    }
  return false;
}
for (let i = 0; i < 50 && adjust(); i++);

/** O que sobrou sem acordo. Pedido opcional não impede o uso. */
const clash = (name: string, version: string) =>
  peers(name, version).some(([peer, range]) => !versions.get(name)![version]!.peerDependenciesMeta?.[peer]?.optional && !semver.satisfies(chosen.get(peer)!, range));
const answer = (name: string) => {
  if (!options.has(name)) return null;
  const version = chosen.get(name);
  return !version || clash(name, version) ? 'incompativel' : version;
};
console.log(JSON.stringify(Object.fromEntries(names.map((name) => [name, answer(name)]))));
