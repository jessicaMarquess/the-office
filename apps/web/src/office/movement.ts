import { ESC, FESTA, FOLGA, MESA, Y } from './palette';
import { ids, equipe, type Perfil } from './characters';
import type {
  AgentId,
  AgentState,
  NewEvent,
} from '../../../../packages/contracts/src';
export type Pessoa = Perfil & {
  id: AgentId;
  x: number;
  y: number;
  f: number;
  t: number;
  prog: number;
  dir: number;
  naEscada: number | null;
  rota: [number, number, number?][];
  estado: AgentState;
  texto: string;
  fala: string;
  para?: AgentId;
  fila: NewEvent[];
};
export function movimento(calmo: boolean) {
  const A = Object.fromEntries(
    ids.map((id, i): [AgentId, Pessoa] => [
      id,
      {
        ...equipe[id],
        id,
        x: FOLGA[id][0],
        f: FOLGA[id][1],
        y: Y[FOLGA[id][1]],
        dir: 1,
        rota: [],
        estado: 'cafe',
        texto: FOLGA[id][2],
        fala: '',
        t: i,
        prog: 0,
        naEscada: null,
        fila: [],
      },
    ]),
  ) as Record<AgentId, Pessoa>;
  let conf: { x: number; y: number; v: number; k: string }[] = [];
  function rota(a: Pessoa, x: number, f: number) {
    a.rota = [];
    let k = a.f;
    while (k !== f) {
      const up = f > k;
      a.rota.push([ESC[up ? 0 : 1], k]);
      k += up ? 1 : -1;
      a.rota.push([ESC[up ? 1 : 0], k, 1]);
    }
    a.rota.push([x, f]);
    if (calmo) {
      a.x = x;
      a.f = f;
      a.y = Y[f];
      a.rota = [];
      a.naEscada = null;
    }
  }
  function evento(e: NewEvent) {
    const a = A[e.agent];
    a.estado = e.state;
    a.texto = e.text || a.texto;
    a.fala = e.speech || '';
    a.prog = 0;
    a.para = e.target;
    let d = MESA[a.id];
    if (e.state === 'festa') d = [FESTA[a.id], 0];
    if (e.state === 'cafe') {
      const [x, f, fazendo] = FOLGA[a.id];
      d = [x, f];
      a.texto = fazendo;
    }
    if (e.state === 'entregando' && e.target) {
      const [x, f] = MESA[e.target];
      d = [x + (a.id === 'dev1' || a.id === 'pm' ? -26 : 26), f];
    }
    rota(a, d[0], d[1]);
    if (e.state === 'festa' && a.id === 'rev') solta();
  }
  function passo(dt: number) {
    for (const a of ids.map((i) => A[i])) {
      if (!calmo) a.t += dt;
      let v = dt * (a.naEscada != null ? 34 : 46);
      while (v > 0 && a.rota.length) {
        const [x, f, e] = a.rota[0];
        if (e && a.naEscada == null && f !== a.f) {
          a.naEscada = Math.min(a.f, f);
        }
        const dx = x - a.x,
          m = Math.min(Math.abs(dx), v);
        if (dx) a.dir = Math.sign(dx);
        a.x += Math.sign(dx) * m;
        v -= m;
        if (a.naEscada != null) {
          const p = (a.x - ESC[0]) / (ESC[1] - ESC[0]);
          a.y = Y[a.naEscada] - p * 68;
        }
        if (Math.abs(x - a.x) < 0.01) {
          a.f = f;
          a.y = Y[f];
          a.naEscada = null;
          a.rota.shift();
        }
      }
      if (!a.rota.length) {
        a.prog += dt;
        if (a.estado === 'entregando' && a.para)
          a.dir = Math.sign(MESA[a.para][0] - a.x);
      }
    }
    for (const p of conf) {
      p.y += p.v * dt;
      p.x += Math.sin(p.y / 5) * 0.3;
    }
    conf = conf.filter((p) => p.y < 251);
  }
  const solta = () => {
    if (!calmo)
      for (let i = 0; i < 70; i++)
        conf.push({
          x: 42 + Math.random() * 160,
          y: 192 - Math.random() * 4,
          v: 14 + Math.random() * 22,
          k: ['#e5604d', '#ffd23f', '#4fb286', '#4d86d6', '#e86f9a'][i % 5],
        });
  };
  return {
    A,
    evento,
    passo,
    get conf() {
      return conf;
    },
  };
}
