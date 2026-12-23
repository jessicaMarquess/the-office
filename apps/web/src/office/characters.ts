import { mk, R, type Ctx } from './palette';
import type { AgentId } from '../../../../packages/contracts/src';
export const equipe = {
  pm: {
    nome: 'Neuza',
    tipo: 'a rainha do LinkedIn',
    papel: 'PM',
    motor: 'Claude',
    pele: '#c98a5e',
    cab: '#3a2230',
    roupa: '#f0b93a',
    calca: '#4a4f7a',
    estilo: 'coque',
    bordao: 'Bora alinhar isso?',
  },
  design: {
    nome: 'Adalberto',
    tipo: 'o hipster',
    papel: 'Designer',
    motor: 'Claude',
    pele: '#f0bd94',
    cab: '#b5602f',
    roupa: '#d9534a',
    calca: '#3b5a63',
    estilo: 'hipster',
    bordao: 'Esse café é de origem?',
  },
  dev1: {
    nome: 'Creusa',
    tipo: 'a nerdola',
    papel: 'Dev front-end',
    motor: 'Claude',
    pele: '#8a5638',
    cab: '#231820',
    roupa: '#4fb286',
    calca: '#39406b',
    estilo: 'cachos',
    bordao: 'Tecnicamente falando...',
  },
  dev2: {
    nome: 'Genivaldo',
    tipo: 'o gótico',
    papel: 'Dev back-end',
    motor: 'Codex',
    pele: '#f3e6e6',
    cab: '#231d2e',
    roupa: '#3a3346',
    calca: '#2c2736',
    estilo: 'gotico',
    bordao: 'Modo escuro. Sempre.',
  },
  qa: {
    nome: 'Waldisney',
    tipo: 'o rato de academia',
    papel: 'Testes',
    motor: 'roda os testes, sem IA',
    pele: '#d08f5f',
    cab: '#4a2f22',
    roupa: '#ff7a3d',
    calca: '#2f6fb5',
    estilo: 'maromba',
    bordao: 'Hoje é dia de perna!',
  },
  rev: {
    nome: 'Zuleide',
    tipo: 'a mística',
    papel: 'Revisora',
    motor: 'modelo diferente de quem escreveu',
    pele: '#f3c9a5',
    cab: '#7a3f9a',
    roupa: '#8fd0c4',
    calca: '#b25a8f',
    estilo: 'mistica',
    bordao: 'Mercúrio quebrou o build',
  },
};
export type Perfil = (typeof equipe)[AgentId];
export const ids = Object.keys(equipe) as AgentId[];
export function sprites() {
  const tmp = mk(40, 48),
    tc = tmp.getContext('2d')!,
    sil = mk(40, 48),
    sc = sil.getContext('2d')!;
  const esc = (h: string, k = 0.74) =>
    '#' +
    [1, 3, 5]
      .map((i) =>
        Math.round(parseInt(h.slice(i, i + 2), 16) * k)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('');
  function boneco(a: Perfil, pose: string, q: number) {
    // desenha em tmp; pés em (20,44)
    const c = tc,
      P = (x: number, y: number, w: number, h: number, k: string) =>
        R(c, 20 + x, 44 + y, w, h, k),
      s = esc(a.roupa),
      cs = esc(a.calca),
      ps = esc(a.pele, 0.82),
      hs = esc(a.cab, 0.7);
    c.clearRect(0, 0, 40, 48);
    const M = Number(a.estilo === 'maromba'),
      mg = M ? a.pele : a.roupa,
      ms = M ? ps : s,
      xadrez = (x: number, y: number, w: number, h: number) => {
        for (let i = 1; i < w; i += 4) P(x + i, y, 1, h, '#7a2430');
        for (let j = 2; j < h; j += 4) P(x, y + j, w, 1, '#7a2430');
      };
    if (pose === 'costas' || pose === 'pufe') {
      // sentado de costas, na cadeira ou no pufe
      const m = q % 2,
        pufe = pose === 'pufe';
      if (!pufe) {
        P(-6, -3, 12, 1, '#4b4048');
        P(-1, -8, 2, 6, '#4b4048');
        P(-5, -2, 2, 2, '#2f2732');
        P(3, -2, 2, 2, '#2f2732');
      }
      P(-6, -21, 12, 11, a.roupa);
      P(3, -21, 3, 11, s);
      P(-9, -19 - m, 3, 6, a.roupa);
      P(6, -19 - (1 - m), 3, 6, s);
      P(-9, -20 - m, 3, 2, a.pele);
      P(6, -20 - (1 - m), 3, 2, ps);
      if (pufe) {
        P(-9, -12, 18, 10, '#8a5fd6');
        P(-11, -8, 22, 8, '#8a5fd6');
        P(-9, -12, 16, 1, '#b08cf0');
        P(-11, -2, 22, 2, '#6540a8');
      } else {
        P(-6, -17, 12, 9, '#5b6b8c');
        P(-6, -17, 12, 1, '#8296bd');
        P(4, -16, 2, 8, '#445070');
      }
      P(-2, -23, 4, 2, ps);
      P(-5, -32, 10, 9, a.cab);
      P(3, -31, 2, 8, hs);
      P(-6, -28, 1, 3, a.pele);
      P(5, -28, 1, 3, ps);
      if (a.estilo === 'coque') {
        P(-3, -36, 6, 4, a.cab);
        P(1, -36, 2, 4, hs);
      }
      if (a.estilo === 'hipster') {
        P(-2, -36, 5, 4, a.cab);
        P(1, -36, 2, 4, hs);
        xadrez(-6, -21, 12, 4);
      }
      if (a.estilo === 'gotico') {
        P(-6, -32, 12, 14, a.cab);
        P(-4, -31, 2, 11, '#4b4160');
        P(-6, -19, 2, 3, a.cab);
        P(4, -19, 2, 3, a.cab);
      }
      if (a.estilo === 'maromba') {
        P(-5, -29, 10, 2, '#fff');
      }
      if (a.estilo === 'cachos') {
        P(-7, -33, 14, 9, a.cab);
        P(-5, -35, 10, 2, a.cab);
        P(-4, -33, 2, 2, '#4a3440');
        P(1, -31, 2, 2, '#4a3440');
      }
      if (a.estilo === 'mistica') {
        P(-6, -31, 12, 14, a.cab);
        P(4, -30, 2, 13, hs);
        P(-3, -29, 1, 9, '#a86ac8');
        P(-5, -29, 10, 2, '#ffd23f');
      }
      return;
    }
    const anda = pose === 'anda',
      p = anda ? q % 4 : 0,
      b = anda && p % 2 ? -1 : 0,
      l = anda ? [3, 0, -3, 0][p] : 0;
    // pernas
    P(-3 - l, -11, 4, 9, cs);
    P(-3 - l, -2, 5, 2, '#3a2733');
    P(-1 + l, -11, 4, 9, a.calca);
    P(-1 + l, -2, 5, 2, '#fff');
    if (M) {
      P(-3 - l, -6, 4, 4, ps);
      P(-1 + l, -6, 4, 4, a.pele);
    }
    if (a.estilo === 'gotico') {
      P(-3 - l, -4, 5, 4, '#17121e');
      P(-1 + l, -4, 5, 4, '#17121e');
    }
    if (a.estilo === 'mistica') {
      P(-4, -12, 9, 9, a.calca);
      P(-4, -12, 2, 9, cs);
      P(-4, -5, 9, 1, '#ffd23f');
    }
    // braço de trás
    if (pose === 'festa' || pose === 'mao') {
      P(3, -33, 3 + M, 12, mg);
      P(3, -36, 3, 3, a.pele);
    } else if (pose !== 'peso') P(3 - l, -20 + b, 3 + M, 7, ms);
    P(-5, -22 + b, 9, 12, a.roupa);
    P(-5, -22 + b, 2, 12, s);
    P(-5, -11 + b, 9, 1, s);
    if (a.estilo === 'coque') {
      P(1, -22 + b, 3, 5, '#fff');
      P(2, -22 + b, 1, 4, '#e5604d');
    }
    if (a.estilo === 'mistica') {
      P(1, -20 + b, 3, 3, '#ffd23f');
      P(2, -20 + b, 2, 2, a.roupa);
    }
    if (a.estilo === 'hipster') xadrez(-5, -22 + b, 9, 11);
    if (a.estilo === 'cachos') {
      P(-1, -19 + b, 4, 4, '#ffd23f');
      P(0, -18 + b, 2, 2, '#e5604d');
    }
    if (a.estilo === 'gotico') {
      P(0, -21 + b, 3, 1, '#c9d3da');
      P(1, -20 + b, 1, 3, '#c9d3da');
      P(0, -19 + b, 3, 1, '#c9d3da');
      P(-5, -13 + b, 9, 1, '#c9d3da');
    }
    if (M) {
      P(4, -21 + b, 2, 5, a.roupa);
      P(-6, -22 + b, 1, 6, s);
      P(-3, -22 + b, 2, 1, a.pele);
      P(1, -22 + b, 2, 1, a.pele);
    }
    P(-1, -24 + b, 4, 2, ps);
    P(-4, -32 + b, 9, 9, a.pele);
    P(-4, -25 + b, 9, 1, ps);
    P(5, -28 + b, 1, 2, a.pele);
    P(3, -29 + b, 1, 2, '#2b1a35');
    P(0, -29 + b, 1, 2, '#2b1a35');
    P(1, -26 + b, 3, 1, '#a3483f');
    // cabelo
    P(-5, -33 + b, 9, 3, a.cab);
    P(-5, -32 + b, 3, 7, a.cab);
    P(-5, -32 + b, 1, 7, hs);
    if (a.estilo === 'coque') {
      P(-7, -36 + b, 5, 5, a.cab);
      P(-7, -32 + b, 5, 1, hs);
      P(2, -31 + b, 2, 1, a.cab);
    }
    if (a.estilo === 'hipster') {
      P(-4, -37 + b, 5, 4, a.cab);
      P(-4, -34 + b, 5, 1, hs);
      P(-3, -26 + b, 9, 4, a.cab);
      P(-2, -22 + b, 6, 1, hs);
      P(1, -27 + b, 5, 1, hs);
      P(2, -25 + b, 2, 1, '#a3483f');
    }
    if (a.estilo === 'gotico') {
      P(-6, -33 + b, 5, 14, a.cab);
      P(-5, -35 + b, 9, 3, a.cab);
      P(0, -32 + b, 2, 4, a.cab);
      P(-5, -31 + b, 1, 10, '#4b4160');
      P(3, -30 + b, 2, 1, '#2b1a35');
      P(3, -27 + b, 1, 1, '#6a4a80');
      P(1, -26 + b, 3, 1, '#5a1f3a');
    }
    if (M) {
      P(-5, -31 + b, 10, 2, '#fff');
      P(-5, -30 + b, 10, 1, '#e5604d');
      P(-1, -24 + b, 5, 1, hs);
    }
    if (a.estilo === 'cachos') {
      P(-7, -35 + b, 11, 5, a.cab);
      P(-7, -32 + b, 4, 9, a.cab);
      P(-3, -36 + b, 7, 2, a.cab);
      P(-4, -34 + b, 2, 2, '#4a3440');
      P(1, -34 + b, 2, 1, '#4a3440');
      P(-1, -30 + b, 3, 4, '#fff');
      P(3, -30 + b, 3, 4, '#fff');
      P(0, -29 + b, 1, 2, '#2b1a35');
      P(4, -29 + b, 1, 2, '#2b1a35');
      P(-3, -29 + b, 9, 1, '#e5604d');
      P(0, -29 + b, 1, 2, '#2b1a35');
      P(4, -29 + b, 1, 2, '#2b1a35');
      P(2, -26 + b, 2, 1, '#fff');
    }
    if (a.estilo === 'mistica') {
      P(-5, -31 + b, 10, 1, '#ffd23f');
      P(3, -31 + b, 2, 2, '#e5604d');
      P(-6, -29 + b, 4, 13, a.cab);
      P(-6, -30 + b, 1, 14, hs);
      P(3, -33 + b, 2, 2, a.cab);
    }
    // braço da frente
    if (pose === 'festa') {
      P(-7 - M, -33, 3 + M, 12, mg);
      P(-7 - M, -36, 3, 3, a.pele);
    } else if (pose === 'peso') {
      const g = [0, -3, -7, -10, -10, -7, -3, 0][q % 8];
      P(-8, -22 + g / 2, 4, 8, mg);
      P(4, -22 + g / 2, 4, 8, mg);
      P(-8, -26 + g, 3, 5, a.pele);
      P(5, -26 + g, 3, 5, a.pele);
      P(-15, -27 + g, 31, 2, '#c9d3da');
      P(-15, -31 + g, 3, 10, '#2c2943');
      P(-12, -30 + g, 2, 8, '#e5604d');
      P(13, -31 + g, 3, 10, '#2c2943');
      P(11, -30 + g, 2, 8, '#e5604d');
    } else if (pose === 'cafe' || pose === 'energetico') {
      const g = q % 12 < 2 ? -3 : 0;
      P(-1, -19, 3, 5, s);
      P(1, -17 + g, 5, 3, mg);
      P(5, -18 + g, 3, 3, a.pele);
      if (pose === 'energetico') {
        P(6, -23 + g, 3, 6, '#2fc46b');
        P(6, -23 + g, 3, 1, '#e8eef2');
        P(7, -21 + g, 1, 2, '#ffd23f');
      } else {
        P(6, -21 + g, 4, 4, '#fff');
        P(6, -21 + g, 4, 1, '#8a5638');
      }
    } else if (pose === 'fala') {
      const g = q % 4 < 2 ? 0 : -2;
      P(-1, -20, 3, 5, s);
      P(1, -17 + g, 6, 3, mg);
      P(6, -18 + g, 3, 3, a.pele);
    } else {
      P(-2 + l - M, -20 + b, 3 + M, 8, ms);
      P(-2 + l, -13 + b, 3, 2, a.pele);
    }
  }
  function carimba(c: Ctx, x: number, y: number, flip = false) {
    sc.globalCompositeOperation = 'source-over';
    sc.clearRect(0, 0, 40, 48);
    sc.drawImage(tmp, 0, 0);
    sc.globalCompositeOperation = 'source-in';
    sc.fillStyle = '#2b1a35';
    sc.fillRect(0, 0, 40, 48);
    c.save();
    c.translate(Math.round(x), Math.round(y));
    if (flip) c.scale(-1, 1);
    for (const [i, j] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ])
      c.drawImage(sil, -20 + i, -44 + j);
    c.drawImage(tmp, -20, -44);
    c.restore();
  }
  return { tc, boneco, carimba };
}
