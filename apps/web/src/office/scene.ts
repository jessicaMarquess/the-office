import { FOLGA, R, W, H, MESA, Y } from './palette';
import { criaPredio, jogos, letreiro, nuvem, pintaCeu, natal } from './building';
import { ids, sprites } from './characters';
import { movimento, type Pessoa } from './movement';
import { cachorros } from './dogs';
import {
  Stage,
  type AgentId,
  type NewEvent,
} from '../../../../packages/contracts/src';
export interface Painel {
  etapa: number;
  sel: AgentId | null;
  parado: boolean;
  vel: number;
  textos: string[];
  log: { nome?: string; texto: string }[];
}
export const inicial: Painel = {
  etapa: 0,
  sel: null,
  parado: false,
  vel: 1,
  textos: ids.map((id) => FOLGA[id][2]),
  log: [],
};
export function montar(
  cv: HTMLCanvasElement,
  balões: Map<string, HTMLDivElement>,
  publicar: (p: Painel) => void,
  falar: (id: string, texto: string, pede: boolean) => void,
) {
  const palco = cv.parentElement!;
  const calmo = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const predio = criaPredio(),
    sprite = sprites(),
    { boneco, carimba } = sprite;
  const g = cv.getContext('2d')!;
  const { caes, pinscher, caramelo } = cachorros(g, sprite, calmo);
  let mundo = movimento(calmo),
    A = mundo.A;
  let sel: AgentId | null = null,
    parado = false,
    vel = 1,
    etapa = 0,
    notas = 0,
    rel = 0,
    log: Painel['log'] = [];
  function atualizar() {
    publicar({
      etapa,
      sel,
      parado,
      vel,
      log,
      textos: ids.map((i) =>
        A[i].estado === 'festa' ? 'Comemorando a entrega' : A[i].texto,
      ),
    });
  }
  function escolhe(i: AgentId) {
    sel = sel === i ? null : i;
    atualizar();
  }
  function consome() {
    for (const id of ids) {
      const a = A[id];
      if (a.rota.length || (a.prog < 1.2 && a.estado !== 'cafe')) continue;
      const e = a.fila.shift();
      if (!e) continue;
      if (e.stage) {
        etapa = Math.max(etapa, Stage.options.indexOf(e.stage));
        notas = [0, 5, 4, 2, 1, 0][etapa];
      }
      mundo.evento(e);
      if (e.text && e.state !== 'cafe')
        log = [{ nome: a.nome, texto: e.text }, ...log].slice(0, 60);
      atualizar();
    }
  }
  let S = 1,
    VW = 480,
    OY = 0,
    cam = 0,
    camIni = false,
    ceu: HTMLCanvasElement;
  function mede() {
    const w = palco.clientWidth,
      h = palco.clientHeight;
    if (!w || !h) return;
    S = Math.max(
      1,
      Math.floor(Math.min(h / H, Math.max(w / W, 1.5)) * 2) / 2,
    );
    VW = Math.ceil(w / S);
    const VH = Math.max(H, Math.ceil(h / S));
    OY = Math.min(VH, Math.floor(h / S)) - H;
    palco.style.setProperty(
      '--fala',
      Math.max(14, Math.min(20, Math.round(S * 5.5))) + 'px',
    );
    cv.width = VW;
    cv.height = VH;
    cv.style.width = VW * S + 'px';
    cv.style.height = VH * S + 'px';
    ceu = pintaCeu(VW, VH, OY);
  }
  const ro = new ResizeObserver(mede);
  ro.observe(palco);
  mede();
  const CORES = ['#7ff0c4', '#ffd23f', '#ff9a80', '#9cc8ff', '#e3a6ff'];
  function tela(a: Pessoa) {
    if (a.id === 'qa') {
      const on = a.estado === 'testando' && !a.rota.length,
        p = on ? (calmo ? 1 : Math.min(1, a.prog / 3.5)) : 0;
      R(g, 399, 196, 26, 12, '#2b1a35');
      R(g, 400, 197, 24, 10, on ? '#2d2a4d' : '#3d3a55');
      R(g, 402, 200, 20, 3, '#5d5980');
      R(g, 402, 200, 20 * p, 3, p < 1 ? '#ffd23f' : '#7ff0c4');
      return;
    }
    const [x, f] = MESA[a.id],
      y = Y[f],
      on =
        !a.rota.length && !['cafe', 'entregando', 'festa'].includes(a.estado),
      X = x - 4,
      W2 = 42,
      yy = y - 44;
    R(g, X + 17, y - 21, 8, 4, '#5b4456');
    R(g, X - 1, yy - 1, W2 + 2, 24, '#2b1a35');
    R(g, X, yy, W2, 22, on ? '#2d2a4d' : '#3d3a55');
    if (!on) {
      R(g, X + W2 / 2 - 2, yy + 9, 4, 4, '#5d5980');
      return;
    }
    const q = Math.floor(calmo ? 36 : a.prog * 6);
    if (a.estado === 'desenhando') {
      R(g, X, yy, W2, 22, '#fff');
      R(g, X + 2, yy + 2, W2 - 4, 4, '#e86f9a');
      [8, 16, 24].forEach(
        (k, i) =>
          q > i * 5 &&
          R(
            g,
            X + 3 + i * 13,
            yy + 8,
            10,
            8,
            ['#ffd23f', '#7ff0c4', '#9cc8ff'][i],
          ),
      );
      if (q > 14) R(g, X + 3, yy + 18, 24, 2, '#2b1a35');
      const mx = X + 20 + Math.sin(a.t * 2) * 15,
        my = yy + 11 + Math.cos(a.t * 3) * 7;
      R(g, mx, my, 2, 3, '#2b1a35');
    } else if (a.estado === 'testando') {
      const p = calmo ? 1 : Math.min(1, a.prog / 3);
      R(g, X + 4, yy + 9, 34, 5, '#5d5980');
      R(g, X + 4, yy + 9, 34 * p, 5, p < 1 ? '#ffd23f' : '#7ff0c4');
      for (let i = 0; i < 6 * p; i++)
        R(g, X + 4 + i * 6, yy + 17, 3, 2, '#7ff0c4');
    } else if (a.estado === 'aguardando') {
      R(g, X, yy, W2, 22, '#7ff0c4');
      R(g, X + 19, yy + 4, 4, 9, '#12342a');
      R(g, X + 19, yy + 15, 4, 3, '#12342a');
    } else {
      const ler = a.estado === 'lendo' || a.estado === 'revisando',
        n = ler ? 6 : Math.min(6, 1 + Math.floor(q / 7));
      for (let i = 0; i < n; i++) {
        const k = i + (ler ? Math.floor(q / 6) : 0),
          z = 8 + ((k * 7) % 18),
          ind = (k % 3) * 3;
        const cheio =
          !ler && i === n - 1 && n < 6 ? Math.min(z, (q % 7) * 4) : z;
        R(g, X + 3 + ind, yy + 2 + i * 3, cheio / 2, 1, CORES[k % 5]);
        R(g, X + 4 + ind + cheio / 2, yy + 2 + i * 3, cheio / 2, 1, '#d9d4ee');
      }
      if (a.estado === 'revisando') {
        R(g, X, yy + 5 + (q % 5) * 3, W2, 2, 'rgba(127,240,196,.45)');
      } else if (!ler && q % 4 < 2)
        R(g, X + 5, yy + 3 + n * 3 - 1, 3, 1, '#fff');
    }
    g.fillStyle = 'rgba(190,220,255,.13)';
    g.fillRect(X - 5, yy - 5, W2 + 10, 32);
  }
  function pinta() {
    const t = calmo ? 1 : rel;
    const alvo = sel
      ? A[sel]
      : ids.map((i) => A[i]).find((a) => a.estado !== 'cafe') || A.pm;
    const max = W - VW,
      quer = max > 0 ? Math.max(0, Math.min(max, alvo.x - VW / 2)) : max / 2;
    cam = camIni && !calmo ? cam + (quer - cam) * 0.05 : quer;
    camIni = true;
    const cx = Math.round(cam);
    g.drawImage(ceu, 0, 0);
    for (const [i, y] of [
      [0, 18],
      [1, 34],
      [2, 12],
      [3, 28],
    ])
      nuvem(g, Math.round(((i * 210 + t * (2 + (i % 2))) % (VW + 80)) - 50), y);
    g.save();
    g.translate(-cx, OY);
    g.drawImage(predio, 0, 0);
    // recados do kanban
    for (let i = 0; i < notas; i++)
      R(g, 396 + (i % 2) * 6, 67 + Math.floor(i / 2) * 8, 5, 6, CORES[i]);
    for (let i = 0; i < 5 - notas && etapa > 1; i++)
      R(g, 428 + (i % 2) * 6, 67 + Math.floor(i / 2) * 8, 5, 6, '#7ff0c4');
    // servidores, antena, vapor do café, ventilador
    for (const x of [275])
      for (let j = 0; j < 8; j++)
        for (let i = 0; i < 3; i++)
          R(
            g,
            x + 3 + i * 4,
            207 + Math.floor(j * 5.6),
            2,
            1,
            Math.sin(t * (2 + i + (j % 3)) + j * i + x) > 0.1
              ? '#7ff0c4'
              : '#5d5980',
          );
    if (Math.sin(t * 3) > 0) R(g, 179, 11, 3, 2, '#ff3f3f');
    for (let i = 0; i < 3; i++) {
      g.globalAlpha = 0.5;
      R(
        g,
        104 + Math.sin(t * 2 + i * 2) * 2,
        214 - ((t * 5 + i * 5) % 14),
        2,
        2,
        '#fff',
      );
    }
    g.globalAlpha = 1;
    letreiro(g, t, calmo);
    natal(g, t, calmo);
    const folga = (i: AgentId) => A[i].estado === 'cafe' && !A[i].rota.length;
    jogos(g, t, calmo, folga('dev1'), folga('dev2'));
    pinscher(t);
    ids.forEach((i) => tela(A[i]));
    caramelo(t);
    const ord = ids
      .map((i) => A[i])
      .sort((a, b) => Number(!!a.rota.length) - Number(!!b.rota.length));
    for (const a of ord) {
      const anda = a.rota.length,
        q = calmo ? 0 : Math.floor(a.t * 8);
      let pose = 'para',
        y = a.y,
        fl = a.dir < 0;
      if (anda) pose = 'anda';
      else if (a.estado === 'cafe') {
        pose = 'cafe';
        if (a.id === 'dev1') pose = 'fala'; // mãos no fliperama
        if (a.id === 'dev2') pose = 'pufe';
        if (a.id === 'qa') pose = 'energetico';
        if (a.f === 1) fl = false;
      } else if (a.estado === 'festa') {
        pose = 'festa';
        if (!calmo) y -= Math.abs(Math.sin(a.t * 7)) * 5;
      } else if (a.estado === 'entregando') pose = 'fala';
      else if (a.estado === 'aguardando') {
        pose = 'mao';
        fl = false;
      } else if (a.id === 'qa') {
        pose = 'peso';
        fl = false;
      } else pose = 'costas';
      R(g, a.x - 7, a.y - 1, 15, 2, 'rgba(50,25,50,.25)');
      boneco(a, pose, q);
      carimba(g, a.x, y, fl);
      if (sel === a.id) {
        const k = Math.round(Math.sin(a.t * 5));
        R(g, a.x - 3, y - 46 + k, 7, 2, '#ffd23f');
        R(g, a.x - 1, y - 44 + k, 3, 2, '#ffd23f');
      }
    }
    for (const p of mundo.conf) R(g, p.x, p.y, 2, 2, p.k);
    g.restore();

    for (const [k, [x, y, n]] of Object.entries(caes))
      balao(k, A.rev.estado === 'festa' ? '' : n, (x - cx) * S, (y + OY) * S - 8);
    for (const i of ids) {
      const a = A[i],
        livre =
          a.estado === 'cafe' &&
          !a.rota.length &&
          !calmo &&
          ids[Math.floor(rel / 5) % ids.length] === i &&
          rel % 5 < 3.4;
      const texto =
        a.rota.length && a.estado !== 'entregando'
          ? ''
          : a.fala || (livre ? a.bordao : '');
      const sent =
        !['aguardando', 'entregando', 'festa', 'cafe'].includes(a.estado) &&
        i !== 'qa';
      balao(
        i,
        texto,
        (a.x - cx) * S,
        (a.y + OY - (sent ? 48 : 40)) * S - 6,
        a.estado === 'aguardando',
      );
    }
  }
  const anteriores = new Map<string, string>();
  function balao(
    id: string,
    texto: string,
    x: number,
    y: number,
    pede = false,
  ) {
    const d = balões.get(id);
    if (!d) return;
    if (x < 0 || x > VW * S) texto = '';
    const chave = String(pede) + texto;
    if (anteriores.get(id) !== chave) {
      anteriores.set(id, chave);
      falar(id, texto, pede);
    }
    if (!texto) return;
    const l = Math.max(
      6,
      Math.min(palco.clientWidth - d.offsetWidth - 6, x - d.offsetWidth / 2),
    );
    d.style.transform =
      'translate(' +
      Math.round(l) +
      'px,' +
      Math.round(Math.max(4, y - d.offsetHeight)) +
      'px)';
  }
  cv.onclick = (e: MouseEvent) => {
    const b = cv.getBoundingClientRect(),
      x = (e.clientX - b.left) / S + cam,
      y = (e.clientY - b.top) / S - OY;
    const a = ids.find(
      (i) => Math.abs(A[i].x - x) < 12 && y > A[i].y - 42 && y < A[i].y + 4,
    );
    if (a) escolhe(a);
  };

  let ult = performance.now(),
    frame: number;
  function loop(n: number) {
    const dt = Math.min(0.1, (n - ult) / 1000);
    ult = n;
    if (!parado) {
      rel += dt;
      for (let i = 0; i < vel; i++) mundo.passo(dt);
      consome();
    }
    pinta();
    frame = requestAnimationFrame(loop);
  }
  function parar() {
    cancelAnimationFrame(frame);
  }
  function voltar(e: PageTransitionEvent) {
    if (!e.persisted) return;
    ult = performance.now();
    frame = requestAnimationFrame(loop);
  }
  window.addEventListener('pagehide', parar);
  window.addEventListener('pageshow', voltar);
  frame = requestAnimationFrame(loop);
  return {
    escolhe,
    pausa() {
      parado = !parado;
      atualizar();
    },
    velocidade() {
      vel = vel === 4 ? 1 : vel * 2;
      atualizar();
    },
    novo(prompt: string) {
      mundo = movimento(calmo);
      A = mundo.A;
      etapa = notas = 0;
      log = [{ texto: 'Novo projeto: ' + prompt }];
      atualizar();
    },
    receber(e: NewEvent) {
      const fila = A[e.agent].fila;
      fila.push(e);
      if (fila.length > 3) fila.shift();
    },
    desmontar() {
      window.removeEventListener('pagehide', parar);
      window.removeEventListener('pageshow', voltar);
      parar();
      ro.disconnect();
      cv.onclick = null;
    },
  };
}
