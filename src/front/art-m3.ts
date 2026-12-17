/** Printed panels, plates and lit windows of machine #3 「狐宵祭」. Original artwork; millimetre coordinates. */
import { type PayTable, PRINT_DENSITY } from './art.ts';
import { ART_CHASSIS } from './chassis.ts';
import { lettering } from './lettering.ts';
import { band, image, label, type Pen } from './print.ts';
import type { Skin, SkinTheme } from './skin.ts';
import { M3_SYMBOLS } from './symbols-m3.ts';

const THEMES: SkinTheme[] = [
  { id: 'A', name: '宵の紫＋朱', frame: { color: '#33164f', metalness: 0.42, roughness: 0.3 }, deck: { color: '#3a2458', metalness: 0.7, roughness: 0.36 }, gem: '#ff6a2a', resin: '#4a140c', glow: 0.62 },
];
const INK = '#1a0a22';
const GOLD = '#e9b949';
const FIRE: [number, string][] = [[0, '#fff6b8'], [0.42, '#ffc23a'], [0.72, '#f4661e'], [1, '#c41e10']];
const FLARE: [number, string][] = [[0, '#fffbe0'], [0.5, '#ffe45a'], [1, '#ff9a1e']];

type Vec = [number, number];

/** outlined brush letters straight on the print */
function brush(g: Pen, text: string, x: number, y: number, size: number, fill: string | CanvasGradient, ink = INK, weight = 0.2, font = 'Matsuri') {
  g.font = `400 ${size}px ${font}, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = ink;
  g.lineWidth = size * weight;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
}

function sheet(w: number, h: number, scale: number): [HTMLCanvasElement, Pen] {
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const g = c.getContext('2d')!;
  g.scale(scale, scale);
  return [c, g];
}

/** white fox face, centred on 0,0 in a box about 2 wide and 2.3 high: the same face as on the symbols and the mask */
function fox(g: Pen, x: number, y: number, size: number) {
  g.save();
  g.translate(x, y);
  g.scale(size, size);
  const half = (side: number, paint: () => void) => {
    g.save();
    g.scale(side, 1);
    paint();
    g.restore();
  };
  const face = new Path2D('M0-.62C.2-.62 .3-.66 .38-.72L.84-1.2C.98-.8 1-.3 .86.06C.74.4 .4.72 0 1.1C-.4.72-.74.4-.86.06C-1-.3-.98-.8-.84-1.2L-.38-.72C-.3-.66-.2-.62 0-.62Z');
  g.lineJoin = 'round';
  g.strokeStyle = INK;
  g.lineWidth = 0.16;
  g.stroke(face);
  g.fillStyle = '#fff6e6';
  g.fill(face);
  for (const side of [-1, 1])
    half(side, () => {
      g.fillStyle = '#d42a1a';
      g.fill(new Path2D('M.78-1L.48-.68C.62-.62 .74-.5 .8-.36C.86-.6 .86-.84 .78-1Z'));
      g.fill(new Path2D('M.82.02C.6.02 .5.1 .4.24C.56.16 .68.16 .78.2ZM.7.36C.56.32 .46.36 .36.46C.5.42 .58.44 .64.48Z'));
      g.fillStyle = INK;
      g.fill(new Path2D('M.16-.02C.3-.2 .54-.26 .72-.22C.62-.04 .4.1 .16-.02Z'));
    });
  g.fillStyle = '#d42a1a';
  g.fill(new Path2D('M0-.56C.16-.4 .14-.24 0-.1C-.14-.24-.16-.4 0-.56Z'));
  g.fillStyle = INK;
  g.fill(new Path2D('M-.1.74H.1L0 .88Z'));
  g.restore();
}

/** the two windows that light up once the screen has announced it */
function notice(name: 'art' | 'bonus'): HTMLCanvasElement {
  const [, , w, h] = ART_CHASSIS.notices![name];
  const [c, g] = sheet(w, h, 8);
  if (name === 'art') {
    const r = w / 2 - 2;
    const sun = g.createRadialGradient(w / 2, r + 2, 2, w / 2, r + 2, r);
    sun.addColorStop(0, '#fff2a8');
    sun.addColorStop(0.6, '#ffae2e');
    sun.addColorStop(1, '#d8401a');
    g.beginPath();
    g.arc(w / 2, r + 2, r, 0, 7);
    g.fillStyle = sun;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = GOLD;
    g.stroke();
    // rays of fox fire behind the face
    g.save();
    g.clip();
    g.fillStyle = '#e8431c99';
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      g.beginPath();
      g.moveTo(w / 2, r + 2);
      g.arc(w / 2, r + 2, r, a - 0.11, a + 0.11);
      g.fill();
    }
    g.restore();
    fox(g, w / 2, r + 2, r * 0.66);
    brush(g, '狐宵', w / 2, h - 9.5, 15.5, '#fff2b0', INK, 0.28, 'Omatsuri');
  } else {
    g.beginPath();
    g.roundRect(1.5, 1.5, w - 3, h - 3, 5);
    const red = g.createLinearGradient(0, 0, 0, h);
    red.addColorStop(0, '#ff5a2a');
    red.addColorStop(0.5, '#d61f14');
    red.addColorStop(1, '#ff5a2a');
    g.fillStyle = red;
    g.fill();
    g.lineWidth = 1.6;
    g.strokeStyle = GOLD;
    g.stroke();
    const face = g.createLinearGradient(0, 0, 0, h);
    for (const i of [0, 1, 2]) FLARE.forEach(([at, color]) => face.addColorStop(Math.min(1, (i + at * 0.96) / 3), color));
    ['大', '当', 'り'].forEach((char, i) => brush(g, char, w / 2, 23 + i * 39, 40, face, INK, 0.16, 'Omatsuri'));
  }
  return c;
}

const PLATE: Record<string, [string, string]> = {
  '3BET': ['三', '#d6331f'], '2BET': ['二', '#d99a1c'], '1BET': ['一', '#2c62b4'], START: ['始動', '#3a2056'], REPLAY: ['再遊技', '#3a2056'], WAIT: ['待機', '#3a2056'],
};

/** wooden tags: the bet as a figure, the rest as small words */
function plate(name: string): HTMLCanvasElement {
  const [, , w, h] = ART_CHASSIS.status[name];
  const [text, color] = PLATE[name];
  const [c, g] = sheet(w, h, 8);
  g.beginPath();
  g.roundRect(0.8, 0.8, w - 1.6, h - 1.6, 2);
  g.fillStyle = color;
  g.fill();
  g.lineWidth = 0.9;
  g.strokeStyle = GOLD;
  g.stroke();
  brush(g, text, w / 2, h / 2 + 0.4, name.endsWith('BET') ? 15 : 7.6, '#fff6dc', INK, 0.22, 'Omatsuri');
  return c;
}

export const M3_SKIN: Skin = {
  id: 'm3',
  layout: 'shrine',
  chassis: ART_CHASSIS,
  mask: true,
  themes: THEMES,
  symbols: M3_SYMBOLS,
  cell: [376, 180],
  lamp: false,
  plate,
  notice,
  async panels(_i, pays: PayTable, s) {
    const [lowerArt, reelArt, bayArt] = await Promise.all(['lower', 'reel', 'bay'].map((n) => image(`/panels/fox-${n}.webp`)));
    const icons = new Map(await Promise.all(Object.entries(M3_SYMBOLS).map(async ([k, svg]) =>
      [k, await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))] as const)));
    const panel = ([w, h]: Vec, art: HTMLImageElement, paint?: (g: Pen, w: number, h: number) => void) => {
      const [c, g] = sheet(w, h, PRINT_DENSITY);
      const k = Math.max(w / art.width, h / art.height);
      g.drawImage(art, (w - art.width * k) / 2, (h - art.height * k) / 2, art.width * k, art.height * k);
      paint?.(g, w, h);
      return c;
    };
    const cell = (g: Pen, k: string, x: number, y: number, w: number) => g.drawImage(icons.get(k)!, x, y, w, (w * 100) / 209);
    const row = (g: Pen, ids: string[], x: number, y: number, w: number) => ids.forEach((k, n) => k && cell(g, k, x + n * w * 0.96, y, w));

    const reel = panel(s.reel, reelArt, (g, w) => {
      const cy = ART_CHASSIS.panels.reel[1];
      const { pitch, windowW, windowH } = ART_CHASSIS;
      const half = pitch + windowW / 2;
      // a gilt frame with cut corners round the windows
      g.save();
      g.shadowColor = '#000c';
      g.shadowBlur = 20;
      band(g, w / 2 - half - 7, cy - windowH / 2 - 6, 2 * half + 14, windowH + 12, '#0b0612', GOLD);
      g.restore();
      // recesses for the lit windows and the tags
      for (const side of [-1, 1]) {
        g.beginPath();
        g.roundRect(w / 2 + side * 168.5 - 26, cy - 70, 52, 140, 5);
        g.fillStyle = '#12081ce6';
        g.fill();
        g.strokeStyle = GOLD;
        g.lineWidth = 0.8;
        g.stroke();
      }
      // the winning combinations above the windows
      const y = cy - windowH / 2 - 24;
      band(g, w / 2 - half - 2, y, 2 * half + 4, 16.5, '#12081c', GOLD);
      const combos: [string[], string][] = [[['7', '7', '7'], '大祭'], [['7', '7', 'BR'], '小祭'], [['BR', 'BR', 'BR'], '']];
      combos.slice(0, 2).forEach(([ids, name], n) => {
        const x = w / 2 - half + 8 + n * 134;
        row(g, ids, x, y + 1.6, 28);
        brush(g, name, x + 104, y + 8.8, 11.5, '#ffd76a', INK, 0.2, 'Omatsuri');
      });
      // pay-line marks between the windows and the side columns
      for (const dy of pays.lines === 1 ? [0] : [-windowH * 0.303, 0, windowH * 0.303])
        for (const side of [-1, 1]) {
          const x = w / 2 + side * (half + 3.2);
          g.beginPath();
          g.moveTo(x - side * 2.4, cy + dy);
          g.lineTo(x + side * 2.4, cy + dy - 3);
          g.lineTo(x + side * 2.4, cy + dy + 3);
          g.fillStyle = '#ffd76a';
          g.fill();
        }
    });

    const lower = panel(s.lower, lowerArt, (g, w, h) => {
      const dark = g.createLinearGradient(0, h - 40, 0, h);
      dark.addColorStop(0, '#12081c00');
      dark.addColorStop(0.4, '#12081cc0');
      g.fillStyle = dark;
      g.fillRect(0, h - 40, w, 40);
      lettering(g, '狐宵祭', {
        x: w * 0.335, y: h * 0.655, w: 196, h: 62, font: 'Matsuri', face: FIRE, side: ['#3a0610', '#8a1410'], depth: 4, ink: INK, outline: 0.1, rim: 0.035,
        size: (u) => (u === 0.5 ? 0.82 : u === 0 ? 1.16 : 1.08), lift: (u) => (u === 0.5 ? -0.04 : 0.02), turn: (u) => (u - 0.5) * 0.05,
      });
      // two lines of four, so each pay keeps room beside its symbols; the frame covers the bottom ~4 mm
      const small = pays.rows.filter(([, text]) => !text.includes('BONUS'));
      const perLine = Math.ceil(small.length / 2);
      const step = (w - 20) / perLine;
      const cellW = 19;
      const symbols = 3 * cellW * 0.96;
      small.forEach(([ids, text], n) => {
        const x = 10 + step * (n % perLine);
        const top = h - 32 + Math.floor(n / perLine) * 10.5;
        row(g, ids, x, top, cellW);
        label(g, text === 'REPLAY' ? '再' : text.replace('押し順', '順'), x + (symbols + step) / 2, top + 4.6, 7, step - symbols - 4, '#fff3d0');
      });
      label(g, pays.note, w / 2, h - 7.6, 3.6, w - 20, '#e8d9c0');
    });
    return { top: panel(s.top, bayArt), reel, lower };
  },
};
