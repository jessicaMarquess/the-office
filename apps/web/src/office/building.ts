import { BAY, ESC, mk, R, W, H, Y, type Ctx } from './palette';
function grad(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  cores: string[],
) {
  // degradê com dithering
  const n = cores.length - 1;
  for (let j = 0; j < h; j++) {
    const p = (j / h) * n,
      i = Math.floor(p),
      fr = p - i;
    R(c, x, y + j, w, 1, cores[i]);
    c.fillStyle = cores[i + 1];
    for (let k = 0; k < w; k++)
      if (fr * 16 > BAY[(j % 4) * 4 + (k % 4)] + 0.5)
        c.fillRect(x + k, y + j, 1, 1);
  }
}
const bola = (c: Ctx, x: number, y: number, r: number, k: string) => {
  for (let j = -r; j <= r; j++) {
    const a = Math.floor(Math.sqrt(r * r - j * j));
    R(c, x - a, y + j, a * 2 + 1, 1, k);
  }
};
function planta(c: Ctx, x: number, y: number, g = 1) {
  R(c, x - 4, y - 7, 9, 7, '#c9623f');
  R(c, x - 4, y - 7, 9, 2, '#e58a5c');
  R(c, x + 2, y - 5, 3, 5, '#a34a33');
  for (const [a, b, h] of [
    [-6, -15, 8],
    [-3, -19, 12],
    [0, -22, 15],
    [3, -18, 11],
    [6, -14, 7],
  ]) {
    R(c, x + a * g, y + b, 2, h, '#2f8f5b');
    R(c, x + a * g, y + b, 1, h - 2, '#5cc27a');
  }
}
function janela(c: Ctx, x: number, y: number, w: number, h: number) {
  R(c, x - 2, y - 2, w + 4, h + 4, '#fff8ea');
  R(c, x - 2, y + h + 2, w + 5, 2, '#b98d6e');
  grad(c, x, y, w, h, ['#a5e4f7', '#dff7f5']);
  R(c, x + 3, y + h - 7, 6, 7, '#8cc6d8');
  R(c, x + 11, y + h - 11, 7, 11, '#9ad2e0');
  R(c, x + w / 2 - 1, y, 2, h, '#fff8ea');
  R(c, x, y + h / 2, w, 1, '#fff8ea');
  c.globalAlpha = 0.6;
  for (let i = 0; i < 6; i++) R(c, x + 4 + i, y + 8 - i, 2, 1, '#fff');
  c.globalAlpha = 1;
}
function luz(c: Ctx, x: number, y: number, w: number, h: number) {
  c.fillStyle = 'rgba(255,244,190,.17)';
  for (let j = 0; j < h; j++) {
    const a = w / 2 + Math.floor(j / 3);
    c.fillRect(Math.round(x - a), y + j, Math.round(a * 2), 1);
  }
}
function lampada(c: Ctx, x: number, ch: number) {
  R(c, x, ch, 1, 5, '#5b4456');
  R(c, x - 7, ch + 5, 15, 2, '#5b4456');
  R(c, x - 6, ch + 7, 13, 1, '#fff6c2');
  luz(c, x, ch + 8, 14, 53);
}
function quadro(
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  cs: string[],
) {
  R(c, x, y, w, h, '#6d4a4a');
  R(c, x + 1, y + 1, w - 2, h - 2, cs[0]);
  R(c, x + 3, y + h - 7, w - 6, 4, cs[1]);
  bola(c, x + w - 7, y + 6, 2, cs[2]);
}
function mesa(c: Ctx, x: number, y: number, cor = '#c98650') {
  // x = posição da pessoa
  R(c, x - 30, y - 17, 66, 3, cor);
  R(c, x - 30, y - 17, 66, 1, '#f0b67c');
  R(c, x - 30, y - 14, 66, 1, '#7a4a35');
  R(c, x - 28, y - 13, 3, 13, '#8a5638');
  R(c, x + 31, y - 13, 3, 13, '#8a5638');
  R(c, x + 14, y - 13, 16, 11, '#a96a42');
  R(c, x + 14, y - 8, 16, 1, '#7a4a35');
  R(c, x + 20, y - 11, 4, 1, '#f0b67c');
  R(c, x + 20, y - 6, 4, 1, '#f0b67c');
}
function estante(c: Ctx, x: number, y: number, w: number, h: number) {
  R(c, x, y - h, w, h, '#8a5638');
  for (let j = 2; j < h - 3; j += 11) {
    R(c, x + 2, y - h + j, w - 4, 9, '#5e3a30');
    let k = x + 3,
      i = j;
    while (k < x + w - 6) {
      const b = 2 + ((i * 7 + k) % 3),
        a = 5 + ((i + k) % 4);
      R(
        c,
        k,
        y - h + j + 9 - a,
        b,
        a,
        ['#e5604d', '#f0b93a', '#4fb286', '#4d86d6', '#f4e6d0', '#b06ac2'][
          (k * 3 + i) % 6
        ],
      );
      k += b + ((k + i) % 5 ? 0 : 3);
      i++;
    }
  }
}

export function criaPredio() {
  const predio = mk(W, H);
  {
    const c = predio.getContext('2d')!;
    const sala = (
      x: number,
      w: number,
      f: number,
      cs: string[],
      piso: string[],
    ) => {
      const y = Y[f] - 62;
      grad(c, x, y, w, 50, cs);
      R(c, x, y, w, 2, 'rgba(60,30,60,.28)');
      R(c, x, Y[f] - 14, w, 8, cs[2]);
      R(c, x, Y[f] - 14, w, 1, 'rgba(255,255,255,.5)');
      R(c, x, Y[f] - 6, w, 6, piso[0]);
      for (let i = 0; i < w; i += 12)
        (R(c, x + i, Y[f] - 6, 6, 3, piso[1]),
          R(c, x + i + 6, Y[f] - 3, Math.min(6, w - i - 6), 3, piso[1]));
    };
    R(c, 18, 46, 444, 206, '#f7ead9');
    sala(24, 184, 2, ['#ffd9e2', '#ffc3cf', '#f59bb0'], ['#d99a68', '#e6ad7a']);
    sala(
      272,
      184,
      2,
      ['#ffedb8', '#ffe09a', '#eebb5c'],
      ['#c98650', '#d99a68'],
    );
    sala(24, 184, 1, ['#cdf3df', '#b0e6cb', '#74c4a0'], ['#c98650', '#d99a68']);
    sala(
      272,
      184,
      1,
      ['#d9d0ff', '#b9b4f5', '#7f86dc'],
      ['#5b5a9a', '#6c6bb0'],
    );
    sala(24, 184, 0, ['#ffd7b3', '#ffc596', '#e58a5c'], ['#fff1dc', '#e5604d']);
    sala(
      272,
      184,
      0,
      ['#e6dafa', '#d3c2f2', '#a78ad2'],
      ['#cfc6dd', '#e4ddec'],
    );
    for (const f of [0, 1, 2])
      sala(
        212,
        56,
        f,
        ['#e9f0ee', '#d8e4e2', '#a9bfc0'],
        ['#b9c8c8', '#cbd8d6'],
      );

    // lajes e paredes em corte
    const laje = (y: number) => {
      R(c, 16, y, 448, 6, '#fff5e6');
      R(c, 16, y + 4, 448, 2, '#c9a78f');
      R(c, 16, y, 448, 1, '#7a5563');
      R(c, 16, y + 5, 448, 1, '#7a5563');
    };
    [48, 116, 184].forEach(laje);
    for (const f of [0, 1, 2]) {
      const y = Y[f] - 62;
      for (const x of [208, 268]) {
        R(c, x, y, 4, 20, '#fff5e6');
        R(c, x + 3, y, 1, 20, '#c9a78f');
        R(c, x - 1, y + 20, 6, 2, '#7a5563');
      }
    }
    for (const x of [18, 456]) {
      R(c, x, 48, 6, 204, '#fff5e6');
      R(c, x + 4, 54, 2, 198, '#c9a78f');
      R(c, x, 48, 1, 204, '#7a5563');
      R(c, x + 5, 54, 1, 198, '#7a5563');
    }
    // vão e escadas
    for (const f of [0, 1]) {
      const y = Y[f + 1];
      R(c, 226, y, 40, 6, '#d8e4e2');
      R(c, 226, y, 40, 1, '#6f8a90');
      for (let x = 228; x < 266; x += 4) R(c, x, y + 1, 1, 2, '#6f8a90');
      for (let i = 0; i < 17; i++) {
        const x = ESC[0] + (i * 36) / 17,
          yy = Y[f] - (i + 1) * 4;
        R(c, x - 2, yy, 7, 2, '#e5604d');
        R(c, x - 2, yy + 2, 7, 1, '#8d3140');
        R(c, x + 1, yy + 3, 3, 4, '#b9474a');
      }
    }
    janela(c, 232, 64, 18, 22);
    R(c, 216, 88, 8, 10, '#e5604d');
    R(c, 217, 89, 6, 2, '#fff');

    // DESIGN
    lampada(c, 104, 54);
    janela(c, 34, 66, 34, 26);
    quadro(c, 146, 62, 20, 16, ['#ffe9a8', '#e86f9a', '#4d86d6']);
    quadro(c, 170, 66, 16, 20, ['#bdeee0', '#4fb286', '#ff7a66']);
    (
      [
        ['#e5604d', 0],
        ['#f0b93a', 1],
        ['#4fb286', 2],
        ['#4d86d6', 3],
        ['#b06ac2', 4],
      ] as const
    ).forEach(([k, i]) => R(c, 146 + i * 4, 82, 4, 7, k));
    mesa(c, 104, 116, '#f0e2d2');
    R(c, 78, 94, 1, 5, '#5b4456');
    R(c, 76, 93, 7, 6, '#4d86d6');
    R(c, 77, 88, 1, 5, '#e5604d');
    R(c, 79, 87, 1, 6, '#f0b93a');
    R(c, 81, 89, 1, 4, '#4fb286');
    planta(c, 36, 116);
    // cavalete
    R(c, 176, 84, 2, 32, '#8a5638');
    R(c, 164, 84, 2, 32, '#a96a42');
    R(c, 186, 84, 2, 32, '#a96a42');
    R(c, 162, 88, 28, 20, '#fff');
    R(c, 162, 108, 28, 2, '#8a5638');
    bola(c, 172, 97, 5, '#ff7a66');
    R(c, 177, 95, 9, 9, '#4d86d6');
    R(c, 166, 103, 14, 2, '#f0b93a');
    // PM
    lampada(c, 348, 54);
    mesa(c, 348, 116);
    estante(c, 278, 116, 26, 46);
    planta(c, 446, 116);
    janela(c, 310, 66, 16, 22);
    R(c, 392, 62, 52, 32, '#8a5638');
    R(c, 394, 64, 48, 28, '#fffaf0');
    R(c, 409, 66, 1, 24, '#d8c4b6');
    R(c, 425, 66, 1, 24, '#d8c4b6');
    // DEVS, sala conjunta
    lampada(c, 64, 122);
    lampada(c, 150, 122);
    mesa(c, 64, 184);
    mesa(c, 150, 184);
    janela(c, 108, 130, 24, 24);
    planta(c, 200, 184);
    quadro(c, 28, 128, 20, 16, ['#4a4f7a', '#7ff0c4', '#f0b93a']);
    quadro(c, 190, 130, 15, 18, ['#ffe9a8', '#4d86d6', '#e5604d']);
    for (const [x, k] of [
      [40, '#7ff0c4'],
      [122, '#5ad1ff'],
      [126, '#e5604d'],
    ] as const) {
      // latinhas na mesa
      R(c, x, 161, 3, 6, k);
      R(c, x, 161, 3, 1, '#fff');
    }
    R(c, 102, 156, 10, 28, '#8a5638');
    for (const y of [158, 167, 176]) {
      R(c, 103, y, 8, 7, '#5e3a30');
      R(c, 104, y + 2, 2, 5, '#e5604d');
      R(c, 106, y + 1, 2, 6, '#f0b93a');
      R(c, 109, y + 2, 1, 5, '#5ad1ff');
    }
    // JOGOS E ENERGÉTICO
    lampada(c, 404, 122);
    R(c, 326, 180, 78, 4, '#e86f9a');
    R(c, 328, 181, 74, 1, '#ffb3cf');
    // fliperama
    R(c, 308, 140, 20, 44, '#3a2f6b');
    R(c, 308, 140, 20, 3, '#ff5a9c');
    R(c, 305, 148, 4, 14, '#241c47');
    R(c, 302, 163, 8, 3, '#ff5a9c');
    R(c, 304, 161, 1, 2, '#fff');
    R(c, 303, 160, 2, 2, '#ffd23f');
    R(c, 313, 146, 11, 30, '#5a49a6');
    R(c, 316, 152, 5, 5, '#ffd23f');
    R(c, 315, 164, 7, 2, '#7ff0c4');
    R(c, 308, 181, 20, 3, '#241c47');
    // TV, videogame e pufe livre
    R(c, 337, 129, 44, 27, '#241c47');
    R(c, 352, 156, 14, 2, '#241c47');
    R(c, 344, 160, 30, 3, '#8a5638');
    R(c, 348, 157, 9, 3, '#fff');
    R(c, 366, 158, 4, 2, '#ff5a9c');
    bola(c, 392, 177, 8, '#ffd23f');
    R(c, 382, 178, 21, 5, '#e0a62e');
    // geladeira de energético
    R(c, 433, 138, 20, 46, '#1f6b46');
    R(c, 433, 138, 20, 5, '#7ff0c4');
    R(c, 435, 145, 16, 35, '#d5fbef');
    for (let j = 0; j < 4; j++) {
      R(c, 435, 152 + j * 9, 16, 1, '#8fcfb9');
      for (let i = 0; i < 4; i++) {
        const k = ['#2fc46b', '#5ad1ff', '#ff5a4d', '#ffd23f'][(i + j) % 4];
        R(c, 436 + i * 4, 147 + j * 9, 2, 5, k);
        R(c, 436 + i * 4, 147 + j * 9, 2, 1, '#fff');
      }
    }
    R(c, 441, 139, 2, 3, '#1f6b46');
    R(c, 443, 140, 2, 1, '#1f6b46');
    // CAFÉ
    lampada(c, 112, 190);
    lampada(c, 152, 190);
    R(c, 24, 206, 3, 46, '#8d3140');
    R(c, 27, 206, 12, 46, '#e5604d');
    R(c, 29, 209, 8, 18, '#c9f0f5');
    R(c, 36, 231, 2, 3, '#ffe9a8');
    R(c, 84, 202, 40, 20, '#5b3a3e');
    R(c, 86, 204, 36, 16, '#3f2a34');
    for (let i = 0; i < 4; i++) {
      R(c, 89, 207 + i * 3, 12 + (i % 2) * 4, 1, '#fff1dc');
      R(c, 112, 207 + i * 3, 6, 1, '#f0b93a');
    }
    R(c, 92, 234, 62, 18, '#a9573f');
    R(c, 90, 231, 66, 3, '#fff1dc');
    R(c, 90, 233, 66, 1, '#c9a78f');
    for (let x = 96; x < 152; x += 9) R(c, x, 236, 6, 13, '#c26a4d');
    R(c, 98, 217, 16, 14, '#c9d3da');
    R(c, 98, 217, 16, 3, '#8b98a8');
    R(c, 101, 222, 10, 5, '#3f2a34');
    R(c, 110, 218, 2, 1, '#e5604d');
    R(c, 120, 226, 4, 5, '#fff');
    R(c, 126, 226, 4, 5, '#7ff0c4');
    R(c, 136, 227, 14, 4, '#f0b67c');
    R(c, 138, 225, 4, 2, '#e5604d');
    R(c, 144, 225, 4, 2, '#e86f9a');
    R(c, 164, 238, 36, 8, '#4fb286');
    R(c, 162, 228, 6, 22, '#3a9270');
    R(c, 198, 228, 6, 22, '#3a9270');
    R(c, 168, 226, 30, 12, '#6bcf9f');
    R(c, 182, 227, 1, 11, '#3a9270');
    R(c, 165, 250, 3, 2, '#5b3a3e');
    R(c, 198, 250, 3, 2, '#5b3a3e');
    quadro(c, 170, 204, 26, 16, ['#bfe8f5', '#4fb286', '#ffd23f']);
    // REVISÃO
    lampada(c, 334, 190);
    lampada(c, 424, 190);
    mesa(c, 334, 252, '#f0e2d2');
    R(c, 275, 202, 20, 50, '#4a4666');
    R(c, 275, 202, 20, 2, '#6f6a92');
    for (let j = 0; j < 8; j++) R(c, 277, 206 + j * 5.6, 15, 4, '#2c2943');
    R(c, 384, 246, 70, 6, '#4b4a63');
    for (let x = 384; x < 454; x += 10) R(c, x, 246, 5, 6, '#565570'); // tatame
    R(c, 440, 226, 14, 3, '#5b4456');
    R(c, 440, 238, 14, 3, '#5b4456');
    R(c, 443, 226, 2, 24, '#5b4456');
    for (const [y, k] of [
      [222, '#e5604d'],
      [234, '#4d86d6'],
      [245, '#ffd23f'],
    ] as const) {
      R(c, 441, y, 4, 5, k);
      R(c, 449, y, 4, 5, k);
      R(c, 445, y + 2, 4, 1, '#c9d3da');
    }
    R(c, 385, 236, 13, 3, '#e5604d');
    R(c, 387, 239, 2, 10, '#5b4456');
    R(c, 394, 239, 2, 10, '#5b4456');
    // TELHADO
    R(c, 14, 44, 452, 5, '#e5604d');
    R(c, 14, 44, 452, 1, '#ff9a80');
    R(c, 14, 48, 452, 1, '#8d3140');
    R(c, 60, 26, 34, 18, '#b9c8c8');
    R(c, 60, 26, 34, 2, '#e4eeec');
    for (let i = 0; i < 5; i++) R(c, 64, 31 + i * 2, 16, 1, '#7f979a');
    bola(c, 87, 35, 4, '#7f979a');
    for (const x of [300, 316, 332, 348]) planta(c, x, 44);
    R(c, 292, 40, 64, 5, '#8a5638');
    R(c, 410, 22, 30, 16, '#c98650');
    R(c, 410, 22, 30, 2, '#f0b67c');
    for (let x = 414; x < 440; x += 5) R(c, x, 24, 1, 14, '#8a5638');
    R(c, 408, 19, 34, 3, '#8a5638');
    R(c, 412, 38, 2, 6, '#5b4456');
    R(c, 436, 38, 2, 6, '#5b4456');
    R(c, 180, 12, 1, 32, '#5b4456');
    for (let j = 0; j < 4; j++)
      R(c, 174 + j, 15 + j * 4, 13 - j * 2, 1, '#5b4456');
  }
  return predio;
}
/** `vh` é a altura do canvas e `oy` quanto o mundo desce; o que sobra em cima vira céu. */
export function pintaCeu(vw: number, vh: number, oy: number) {
  const ceu = mk(vw, vh);
  const c = ceu.getContext('2d')!;
  grad(c, 0, 0, vw, 216 + Math.max(0, oy), ['#6cc8ee', '#9fe0f4', '#d9f5ef', '#fff0c9']);
  c.translate(0, oy);
  let s = 7;
  const rnd = () => (s = (s * 73 + 41) % 997) / 997;
  for (let x = -10; x < vw; ) {
    const w = 18 + rnd() * 22,
      h = 50 + rnd() * 80;
    R(c, x, 236 - h, w, h, '#a9d8e6');
    for (let j = 6; j < h - 12; j += 8)
      for (let i = 4; i < w - 4; i += 6)
        if (rnd() > 0.4) R(c, x + i, 236 - h + j, 2, 3, '#c9ecf0');
    x += w + rnd() * 8;
  }
  for (let x = -10; x < vw; ) {
    const w = 24 + rnd() * 26,
      h = 26 + rnd() * 46;
    R(c, x, 240 - h, w, h, '#7fbfd0');
    R(c, x, 240 - h, w, 2, '#9ad2de');
    for (let j = 6; j < h - 10; j += 9)
      for (let i = 4; i < w - 5; i += 8)
        R(c, x + i, 240 - h + j, 3, 4, rnd() > 0.5 ? '#fff0c9' : '#6aabbf');
    x += w + rnd() * 12;
  }
  for (let x = 8; x < vw; x += 46) {
    R(c, x, 226, 4, 26, '#8a5638');
    bola(c, x + 2, 218, 12, '#3f9d62');
    bola(c, x - 2, 214, 8, '#63c07c');
    bola(c, x + 7, 221, 6, '#2f8152');
  }
  R(c, 0, 252, vw, 20, '#8c8296');
  R(c, 0, 252, vw, 5, '#e9dfe0');
  R(c, 0, 256, vw, 1, '#b8a9b4');
  for (let x = 0; x < vw; x += 16) R(c, x, 252, 1, 4, '#c9bcc6');
  for (let x = 4; x < vw; x += 28) R(c, x, 264, 14, 2, '#f4ecc8');
  R(c, 0, 272, vw, 4, '#8c8296');
  return ceu;
}
export const nuvem = (c: Ctx, x: number, y: number) => {
  for (const [a, b, r] of [
    [0, 0, 6],
    [9, -3, 8],
    [19, 0, 6],
    [27, 2, 4],
  ])
    bola(c, x + a, y + b, r, '#fff');
  R(c, x - 6, y + 4, 37, 3, '#d6f0f6');
};
const LUZ = ['#ff5a4d', '#ffd23f', '#5ad1ff', '#7ff0c4', '#ff8ac8'];
export function natal(g: Ctx, t: number, calmo: boolean) {
  // árvore no café e pisca-pisca no prédio
  const x = 56,
    y = 252,
    on = (i: number) => calmo || Math.sin(t * 3 + i * 2.1) > -0.3;
  R(g, x - 3, y - 6, 6, 5, '#8a5638');
  R(g, x - 6, y - 3, 12, 3, '#c0392f');
  for (const [a, b, n] of [
    [14, -6, 12],
    [11, -16, 11],
    [8, -26, 10],
    [5, -35, 8],
  ])
    for (let j = 0; j < n; j++) {
      const w = Math.max(1, Math.round((a * (n - j)) / n));
      R(g, x - w, y + b - j, w * 2 + 1, 1, j < 2 ? '#1f6b46' : '#2f9159');
      R(
        g,
        x - w,
        y + b - j,
        Math.max(1, w - 2),
        1,
        j < 2 ? '#2a7d53' : '#49b070',
      );
    }
  [
    [-9, -9],
    [-2, -8],
    [6, -10],
    [-6, -18],
    [2, -19],
    [7, -17],
    [-4, -28],
    [3, -27],
    [0, -36],
    [10, -7],
  ].forEach(([a, b], i) =>
    R(g, x + a, y + b, 2, 2, on(i) ? LUZ[i % 5] : '#8d6a4a'),
  );
  R(g, x - 1, y - 48, 3, 6, '#ffd23f');
  R(g, x - 3, y - 46, 7, 2, '#ffd23f');
  R(g, x, y - 47, 1, 3, '#fff6c2');
  R(g, x - 16, y - 7, 8, 7, '#4d86d6');
  R(g, x - 13, y - 7, 2, 7, '#ffd23f');
  R(g, x + 8, y - 6, 9, 6, '#e86f9a');
  R(g, x + 12, y - 6, 2, 6, '#fff');
  R(g, x + 11, y - 8, 4, 2, '#fff');
  for (let i = 0; i < 37; i++) {
    const X = 18 + i * 12,
      d = [0, 2, 3, 2][i % 4];
    R(g, X, 50 + d, 12, 1, '#1f6b46');
    R(g, X + 5, 51 + d, 2, 3, on(i) ? LUZ[i % 5] : '#8d6a4a');
  }
}

const PLAY = [
  [283, 128, 1, 9],
  [284, 128, 3, 1],
  [286, 129, 1, 3],
  [284, 132, 2, 1],
  [289, 128, 1, 9],
  [290, 136, 3, 1],
  [295, 129, 1, 8],
  [298, 129, 1, 8],
  [296, 128, 2, 1],
  [296, 132, 2, 1],
  [301, 128, 1, 4],
  [305, 128, 1, 4],
  [302, 132, 3, 1],
  [303, 133, 1, 4],
];
/** As telas só ligam quando tem alguém jogando. */
export function jogos(
  g: Ctx,
  t: number,
  calmo: boolean,
  fliperama: boolean,
  videogame: boolean,
) {
  R(g, 305, 149, 3, 12, fliperama ? LUZ[Math.floor(t * 6) % 5] : '#5a49a6');
  if (fliperama) R(g, 306, 150 + (Math.floor(t * 9) % 10), 1, 1, '#fff');
  R(g, 339, 131, 40, 23, videogame ? '#18345c' : '#3d3a55');
  if (videogame) {
    const x = 343 + Math.abs(((t * 22) % 60) - 30),
      y = 134 + Math.abs(((t * 13) % 32) - 16);
    R(g, 341, Math.min(147, y - 2), 2, 6, '#7ff0c4');
    R(g, 375, Math.min(147, y - 3), 2, 6, '#ff8ac8');
    R(g, x, y, 2, 2, '#fff');
    for (let i = 132; i < 153; i += 4) R(g, 358, i, 1, 2, '#4d6a96');
  }
  const neon = calmo || Math.sin(t * 2) > -0.8 ? '#ff5a9c' : '#a04a78';
  for (const [x, y, w, h] of PLAY) R(g, x, y, w, h, neon);
}
const JESGA = [
  ['00111', '00010', '00010', '00010', '00010', '10010', '01100'],
  ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
];
export function letreiro(g: Ctx, t: number, calmo: boolean) {
  // letreiro de neon no telhado; de vez em quando uma letra falha
  R(g, 212, 36, 2, 8, '#5b4456');
  R(g, 266, 36, 2, 8, '#5b4456');
  g.fillStyle = 'rgba(255,90,156,.2)';
  g.fillRect(200, 10, 80, 29);
  R(g, 203, 13, 74, 23, '#7a5563');
  R(g, 204, 14, 72, 21, '#2b1a35');
  for (let i = 0; i < 17; i++) {
    const k = calmo || (i + Math.floor(t * 4)) % 3 ? '#ffd23f' : '#8d6a4a';
    R(g, 206 + i * 4.2, 15, 1, 1, k);
    R(g, 206 + i * 4.2, 33, 1, 1, k);
  }
  JESGA.forEach((letra, n) => {
    const falha = !calmo && Math.floor(t / 5) % 5 === n && t % 5 < 0.7;
    const k = falha && Math.sin(t * 40) > 0 ? '#7d3a5e' : '#ff5a9c';
    letra.forEach((linha, y) =>
      [...linha].forEach((p, x) => {
        if (p !== '1') return;
        R(g, 211 + n * 12 + x * 2, 17 + y * 2, 2, 2, k);
        if (k === '#ff5a9c') R(g, 211 + n * 12 + x * 2, 17 + y * 2, 1, 1, '#ffd0e2');
      }),
    );
  });
}
