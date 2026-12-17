/** Printed panels and plates of machine #1 「ラッキースワロー」. Original artwork; millimetre coordinates. */
import { type PayTable, PRINT_DENSITY, THEMES } from './art.ts';
import { CROWN_CHASSIS } from './chassis.ts';
import { lettering } from './lettering.ts';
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

const GOLD: [number, string][] = [[0, '#fff0a0'], [0.3, '#ffcc33'], [0.5, '#ee8a0c'], [0.54, '#7a2c02'], [0.6, '#f5ad1e'], [0.82, '#ffdf6a'], [1, '#e57c0a']];
const CHROME: [number, string][] = [[0, '#2f8cf0'], [0.36, '#b9e0ff'], [0.5, '#f4fbff'], [0.54, '#33203a'], [0.64, '#a8633f'], [0.82, '#f2cfa0'], [1, '#fff3e0']];
const ROSE: [number, string][] = [[0, '#ffe3ef'], [0.36, '#ff7fb5'], [0.5, '#f0509a'], [0.54, '#7a0f45'], [0.62, '#f0448f'], [0.84, '#ffb3d2'], [1, '#ff6aa8']];

/** faces and sides of the title's two words, for each theme */
const TITLE: Record<string, { big: [number, string][]; bigSide: [string, string]; small: [number, string][]; smallSide: [string, string] }> = {
  A: { big: GOLD, bigSide: ['#4a0612', '#b3121e'], small: CHROME, smallSide: ['#0a1a5a', '#1b48c8'] },
  B: { big: GOLD, bigSide: ['#150a4a', '#3b2fa8'], small: CHROME, smallSide: ['#150a4a', '#3b2fa8'] },
  C: { big: ROSE, bigSide: ['#4a0a35', '#b81e70'], small: GOLD, smallSide: ['#123d12', '#2f8a2a'] },
};

/** "LUCKY" laid over a large "SWALLOW" whose outer letters spread like wings; the name in kana below */
function title(g: Pen, w: number, h: number, theme: string) {
  const { big, bigSide, small, smallSide } = TITLE[theme];
  const ink = '#080418';
  const out = (u: number) => Math.abs(u - 0.5) * 2;
  lettering(g, 'SWALLOW', {
    x: w / 2 + 4, y: h * 0.745, w: 348, h: 51, font: 'Soar', face: big, side: bigSide, depth: 6, ink, outline: 0.13, rim: 0.075,
    size: (u) => 1 + 0.3 * out(u) ** 1.6, lift: (u) => 0.16 - 0.2 * out(u) ** 2 + u * 0.1, turn: (u) => (0.5 - u) * 0.06,
  });
  lettering(g, 'LUCKY', {
    x: 86, y: h * 0.385, w: 118, h: 21, font: 'Soar', face: small, side: smallSide, depth: 2.5, ink, outline: 0.17, rim: 0.075,
    lift: (u) => u * 0.35,
  });
  g.font = '400 10.5px Flight, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.lineWidth = 3.6;
  g.strokeText('ラッキースワロー', w / 2 + 122, h * 0.8);
  g.fillStyle = '#ffffff';
  g.fillText('ラッキースワロー', w / 2 + 122, h * 0.8);
}

function word(g: Pen, text: string, x: number, y: number, size: number, color: string) {
  g.font = `400 ${size}px Soar, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(text, x, y);
}

const BET_COLOR: Record<string, string> = { '3BET': '#ff5a4a', '2BET': '#ffb52e', '1BET': '#3fa0ff' };

/** one status plate: a coloured figure for the bet, a word for the rest, outlined straight on the print */
function plate(name: string): HTMLCanvasElement {
  const bet = name.endsWith('BET');
  const c = document.createElement('canvas');
  c.width = bet ? 240 : 368;
  c.height = bet ? 240 : 144;
  const g = c.getContext('2d')!;
  g.scale(8, 8);
  const [w, h] = [c.width / 8, c.height / 8];
  const text = bet ? name[0] : name;
  g.font = `400 ${bet ? 23 : 10.5}px Soar, sans-serif`;
  g.textAlign = 'center';
  g.lineJoin = 'round';
  const m = g.measureText(text);
  const y = h / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  for (const [color, width] of bet ? [['#fff3c0', 6], ['#0a0620', 2.4]] as const : [['#ffd971', 4.6], ['#0a0620', 3]] as const) {
    g.strokeStyle = color;
    g.lineWidth = width;
    g.strokeText(text, w / 2, y, w - 5);
  }
  g.fillStyle = BET_COLOR[name] ?? '#ffffff';
  g.fillText(text, w / 2, y, w - 5);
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
      c.width = w * PRINT_DENSITY;
      c.height = h * PRINT_DENSITY;
      const g = c.getContext('2d')!;
      g.scale(PRINT_DENSITY, PRINT_DENSITY);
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
      lettering(g, 'BIG BONUS', { x: w / 2, y: 19.5, w: 128, h: 12.5, font: 'Soar', face: GOLD, side: ['#5a0612', '#a01020'], depth: 1.2, ink: '#1c0208', outline: 0.11, rim: 0.03 });
      for (let n = 0; n < 3; n++) cell(g, '7', w / 2 - 117 + n * 79, 22, 76);
      band(g, w / 2 - 92, 60, 184, 18, '#14061cee', '#ffdf8f');
      lettering(g, 'REG BONUS', { x: w / 2 - 59, y: 72.5, w: 56, h: 7, font: 'Soar', face: [[0, '#fff3c0'], [1, '#ffc94a']], side: ['#1c0208', '#1c0208'], depth: 0, ink: '#1c0208', outline: 0.05, rim: 0 });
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
      word(g, `${pays.lines} LINES`, w / 2 - 166, 206, 7.5, '#ffe9a8');
      word(g, 'Lucky Swallow', w / 2 + 164, 206, 5.4, '#ffe9a8');
    });

    const lower = panel(s.lower, sky, (g, w, h) => {
      title(g, w, h, id);
      const small = pays.rows.filter(([, text]) => !text.includes('BONUS'));
      band(g, 12, h - 24, w - 24, 18, ink + 'ee', '#ffdf8f');
      label(g, pays.note, 116, h - 28.5, 6, 200, '#fff6d6');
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
