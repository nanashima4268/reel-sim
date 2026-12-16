/** Printed panels and plates of machine #1 「ラッキースワロー」. Original artwork; millimetre coordinates. */
import { type PayTable, THEMES } from './art.ts';
import { CROWN_CHASSIS } from './chassis.ts';
import { band, gold, gradient, image, label, type Pen } from './print.ts';
import type { Skin } from './skin.ts';
import { M1_SYMBOLS } from './symbols-m1.ts';

/** colours washed over the shared pictures: [blend, colour] in order, for each theme */
const WASH: Record<string, [GlobalCompositeOperation, string][]> = {
  A: [],
  B: [['multiply', '#8f86d8']],
  C: [['hue', '#ff5fa2e0'], ['screen', '#e0709a73']],
};
const INK: Record<string, string> = { A: '#06123a', B: '#0b0628', C: '#4a0a35' };

function title(g: Pen, x: number, y: number, size: number, width: number) {
  const name = 'ラッキースワロー';
  g.save();
  g.translate(x, y);
  g.rotate(-0.055);
  g.transform(1, 0, -0.14, 1, 0, 0);
  g.font = `400 ${size}px Flight, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.scale(width / g.measureText(name).width, 1);
  g.lineJoin = 'round';
  const edge = (color: string | CanvasGradient, weight: number, lift = 0) => {
    g.strokeStyle = color;
    g.lineWidth = size * weight;
    g.strokeText(name, 0, size * lift);
  };
  edge('#05061a', 0.34, 0.06);
  edge(gradient(g, -size / 2, size, gold), 0.24);
  edge('#5a0712', 0.12);
  g.fillStyle = gradient(g, -size / 2, size, ['#fff8d8', '#ffdf4a', '#ff9d1c', '#f2331f', '#b80d20']);
  g.fillText(name, 0, 0);
  g.restore();
}

/** one status plate: a round numbered badge for the bet, a pill for the rest */
function plate(name: string): HTMLCanvasElement {
  const bet = name.endsWith('BET');
  const c = document.createElement('canvas');
  c.width = bet ? 240 : 368;
  c.height = bet ? 240 : 144;
  const g = c.getContext('2d')!;
  g.scale(8, 8);
  const [w, h] = [c.width / 8, c.height / 8];
  g.beginPath();
  if (bet) g.arc(15, 15, 13.4, 0, Math.PI * 2);
  else g.roundRect(1, 1, w - 2, h - 2, 8);
  g.fillStyle = bet ? gradient(g, 0, h, ['#ffffff', '#e4ecff']) : gradient(g, 0, h, ['#f4fbff', '#cfe0ff']);
  g.fill();
  g.lineWidth = 1.6;
  g.strokeStyle = '#ffffff';
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#0a1238';
  g.font = bet ? '400 18px Flight, Gauge, sans-serif' : '700 13px Gauge, PanelUI, sans-serif';
  g.fillText(bet ? name[0] : name, w / 2, h / 2 + 0.8, w - 7);
  return c;
}

export const M1_SKIN: Skin = {
  id: 'm1',
  layout: 'crown',
  chassis: CROWN_CHASSIS,
  themes: THEMES,
  symbols: M1_SYMBOLS,
  cell: [442, 180],
  lamp: true,
  plate,
  async panels(i, pays: PayTable, s) {
    const { id } = THEMES[i];
    const ink = INK[id];
    const [sky, round, sign] = await Promise.all(['lower', 'reel', 'sign'].map((n) => image(`/panels/swallow-${n}.webp`)));
    const icons = new Map(await Promise.all(Object.entries(M1_SYMBOLS).map(async ([k, svg]) =>
      [k, await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))] as const)));
    const panel = ([w, h]: [number, number], art: HTMLImageElement, paint: (g: Pen, w: number, h: number) => void) => {
      const c = document.createElement('canvas');
      c.width = w * 4;
      c.height = h * 4;
      const g = c.getContext('2d')!;
      g.scale(4, 4);
      const k = Math.max(w / art.width, h / art.height);
      g.drawImage(art, (w - art.width * k) / 2, (h - art.height * k) / 2, art.width * k, art.height * k);
      for (const [blend, color] of WASH[id]) {
        g.globalCompositeOperation = blend;
        g.fillStyle = color;
        g.fillRect(0, 0, w, h);
      }
      g.globalCompositeOperation = 'source-over';
      paint(g, w, h);
      g.strokeStyle = gradient(g, 0, h, gold);
      g.lineWidth = 1;
      g.strokeRect(2, 2, w - 4, h - 4);
      return c;
    };
    const cell = (g: Pen, k: string, x: number, y: number, w: number) => g.drawImage(icons.get(k)!, x, y, w, (w * 100) / 246);

    const top = panel(s.top, sign, (g, w) => {
      g.font = '400 13px Flight, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.strokeStyle = '#2b0410';
      g.lineWidth = 3.4;
      g.strokeText('BIG BONUS', w / 2, 13);
      g.fillStyle = gradient(g, 5, 16, ['#fffbdc', '#ffd84a', '#ff9a1f']);
      g.fillText('BIG BONUS', w / 2, 13);
      for (let n = 0; n < 3; n++) cell(g, '7', w / 2 - 117 + n * 79, 22, 76);
      band(g, w / 2 - 92, 60, 184, 18, '#14061cee', '#ffdf8f');
      label(g, 'REG BONUS', w / 2 - 60, 69.5, 10, 54, '#ffe38a');
      ['7', '7', 'BR'].forEach((k, n) => cell(g, k, w / 2 - 26 + n * 37, 62, 35));
    });

    const reel = panel(s.reel, round, (g, w) => {
      // window centres are at y = 146; the plates and the lamp are separate parts in front of the print
      const wx = w / 2 - 142, wy = 146 - 61, ww = 284, wh = 122;
      g.save();
      g.shadowColor = '#000b';
      g.shadowBlur = 24;
      band(g, wx, wy, ww, wh, '#07091a', '#ffd971');
      g.restore();
      for (const side of [-1, 1]) {
        const x = w / 2 + side * 166;
        g.fillStyle = ink + 'd8';
        g.beginPath();
        g.roundRect(x - 25, 146 - 55, 50, 110, 8);
        g.fill();
        g.strokeStyle = '#ffd971';
        g.lineWidth = 0.9;
        g.stroke();
      }
      // pay-line marks between the plates and the windows
      for (const y of [112, 146, 180])
        for (const side of [-1, 1]) {
          g.beginPath();
          g.moveTo(w / 2 + side * 135.5, y);
          g.lineTo(w / 2 + side * 140, y - 3.4);
          g.lineTo(w / 2 + side * 140, y + 3.4);
          g.closePath();
          g.fillStyle = '#ffe38a';
          g.fill();
        }
      label(g, `${pays.lines} LINES`, w / 2 - 166, 206, 8, 40, '#ffe9a8');
      label(g, 'LUCKY SWALLOW', w / 2 + 166, 206, 7, 46, '#ffe9a8');
    });

    const lower = panel(s.lower, sky, (g, w, h) => {
      title(g, w * 0.53, h * 0.55, 60, w * 0.83);
      const small = pays.rows.filter(([, text]) => !text.includes('BONUS'));
      band(g, 12, h - 24, w - 24, 18, ink + 'ee', '#ffdf8f');
      label(g, pays.note, w / 2, h - 30, 7, 260, '#fff6d6');
      const step = (w - 24) / small.length;
      small.forEach(([ids, text], n) => {
        const x = 12 + step * n;
        cell(g, ids[0], x + 4, h - 22.6, 37);
        label(g, text === 'REPLAY' ? '再遊技' : text, x + 57, h - 14.6, text === 'REPLAY' ? 10 : 15, 32, '#fff6d6');
      });
    });
    return { top, reel, lower };
  },
};
