import { R, type Ctx } from './palette';
import type { sprites } from './characters';
export function cachorros(
  g: Ctx,
  { tc, carimba }: ReturnType<typeof sprites>,
  calmo: boolean,
) {
  const caes: Record<string, [number, number, string]> = {};
  function pinscher(t: number) {
    // sentado no sofá, tremendo e latindo de vez em quando
    const P = (x: number, y: number, w: number, h: number, k: string) =>
        R(tc, 20 + x, 44 + y, w, h, k),
      N = '#3a3040',
      N2 = '#574a60',
      T = '#d9853f',
      late = t % 7 < 1.8 && (t * 6) % 2 < 1;
    tc.clearRect(0, 0, 40, 48);
    P(-8, -6, 2, 2, N);
    P(-6, -7, 7, 7, N);
    P(-4, -11, 7, 9, N);
    P(-4, -11, 2, 6, N2);
    P(-6, -2, 5, 2, T);
    P(1, -5, 2, 5, N);
    P(1, -1, 3, 1, T);
    P(1, -9, 2, 3, T);
    P(-3, -18, 7, 7, N);
    P(-3, -22, 2, 5, N);
    P(-2, -20, 1, 3, '#e89a8a');
    P(2, -22, 2, 5, N);
    P(4, -15, 4, 2, T);
    P(7, -15, 1, 1, '#17101c');
    P(3, -13, late ? 3 : 4, 1, T);
    if (late) P(4, -12, 3, 1, '#ff7a86');
    P(1, -16, 2, 2, '#fff');
    P(2, -16, 1, 2, '#17101c');
    P(1, -17, 1, 1, T);
    P(-3, -12, 6, 1, '#e5604d');
    P(1, -11, 1, 1, '#ffd23f');
    carimba(g, 186 + (Math.sin(t * 38) > 0 ? 1 : 0), 238, false);
    caes.gertrude = [187, 213, calmo || t % 7 < 1.8 ? 'Gertrude: au au!' : ''];
  }
  function caramelo(t: number) {
    // vira-lata que passeia pelo térreo
    const c = t % 30,
      a = 226,
      b = 388,
      v = (b - a) / 8,
      vai = c < 15,
      k = c % 15,
      anda = k < 8,
      x = vai ? a + Math.min(8, k) * v : b - Math.min(8, k) * v;
    const P = (x: number, y: number, w: number, h: number, q: string) =>
        R(tc, 20 + x, 44 + y, w, h, q),
      C = '#e0a04e',
      E = '#b97530',
      L = '#f7d9a0',
      f = anda ? Math.floor(t * 7) % 2 : 0,
      rabo = Math.sin(t * 11) > 0 ? 1 : 0;
    tc.clearRect(0, 0, 40, 48);
    if (anda) {
      P(-7 + f * 2, -5, 2, 5, E);
      P(4 - f * 2, -5, 2, 5, E);
      P(-8 - f, -5, 2, 5, C);
      P(6 + f, -5, 2, 5, C);
      P(-9, -11, 17, 7, C);
      P(-6, -5, 11, 1, L);
      P(-9, -11, 14, 1, '#f0b868');
      P(-12, -15 - rabo, 2, 5, C);
      P(-11, -11, 3, 2, C);
      P(-11, -16 - rabo, 3, 2, L);
      cab(5, -10);
    } else {
      P(-12, -3 - rabo, 5, 2, C);
      P(-7, -7, 9, 7, C);
      P(-7, -7, 2, 7, E);
      P(-4, -13, 8, 9, C);
      P(1, -11, 3, 7, L);
      P(2, -5, 2, 5, C);
      P(-4, -2, 6, 2, E);
      P(2, -1, 3, 1, L);
      cab(1, -13);
    }
    function cab(x: number, y: number) {
      P(x - 2, y - 8, 8, 8, C);
      P(x - 3, y - 9, 3, 6, E);
      P(x + 4, y - 9, 2, 4, E);
      P(x + 5, y - 4, 5, 3, L);
      P(x + 9, y - 4, 1, 1, '#2b1a35');
      P(x + 3, y - 6, 1, 2, '#2b1a35');
      P(x + 5, y - 1, 3, 1, E);
      if (!anda) P(x + 6, y - 1, 2, 3, '#ff7a86');
    }
    carimba(g, x, 252, !vai);
    caes.robisvaldo = [
      x + (vai ? 4 : -4),
      222,
      !anda && k < 11.5 ? 'Robisvaldo' : '',
    ];
  }
  return { caes, pinscher, caramelo };
}
