export type Ctx = CanvasRenderingContext2D;
export const mk = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
};
export const W = 480,
  H = 272,
  Y = [252, 184, 116]; // chão de cada andar
export const ESC = [222, 258]; // pé e topo da escada
export const MESA = {
  pm: [348, 2],
  design: [104, 2],
  dev1: [104, 1],
  dev2: [348, 1],
  rev: [334, 0],
  qa: [424, 0],
};
export const CAFE = {
  pm: 77,
  design: 94,
  dev1: 111,
  dev2: 128,
  qa: 145,
  rev: 161,
};
export const R = (
  c: Ctx,
  x: number,
  y: number,
  w: number,
  h: number,
  k: string,
) => {
  c.fillStyle = k;
  c.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
};
export const BAY = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
