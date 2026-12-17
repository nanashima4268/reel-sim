/**
 * Artwork for machine #2 「紅玉坑道」 (RUBY SHAFT): a ruby mine, red-based colours. Original artwork; millimetre coordinates.
 */
import { type PayTable, PRINT_DENSITY } from './art.ts';
import { LCD_CHASSIS } from './chassis.ts';
import { band, gold, gradient, image, label, type Pen } from './print.ts';
import type { PanelArt, PanelSizes, Skin, SkinTheme } from './skin.ts';
import { RUBY_SYMBOLS } from './symbols-m2.ts';

export interface RubyTheme extends SkinTheme {
  /** rock gradient, top -> bottom */
  rock: string[];
  /** ruby light / mid / dark */
  ruby: [string, string, string];
  /** metal trim and logo highlight */
  trim: string;
  /** LCD light colour in the normal stage */
  lamp: string;
}

export const RUBY_THEMES: RubyTheme[] = [
  {
    id: 'A',
    name: '深紅＋黒鉄と金',
    frame: { color: '#2b2d33', metalness: 1, roughness: 0.32 },
    deck: { color: '#26272c', metalness: 0.9, roughness: 0.38 },
    gem: '#ff2a3d',
    resin: '#560818',
    glow: 0.55,
    rock: ['#1a1012', '#2c171a', '#120a0b'],
    ruby: ['#ff6b7a', '#d0102a', '#5a0010'],
    trim: '#f2c14e',
    lamp: '#ffb347',
  },
  {
    id: 'B',
    name: '朱＋シャンパンゴールド',
    frame: { color: '#d8bf8a', metalness: 1, roughness: 0.22 },
    deck: { color: '#c9b07c', metalness: 0.9, roughness: 0.3 },
    gem: '#ff5a1f',
    resin: '#621406',
    glow: 0.5,
    rock: ['#3a1408', '#5a200c', '#2a0e05'],
    ruby: ['#ff9a6b', '#f0301c', '#6a1004'],
    trim: '#fff1c2',
    lamp: '#ffd27a',
  },
  {
    id: 'C',
    name: 'ワインレッド＋白銀',
    frame: { color: '#e6e7eb', metalness: 1, roughness: 0.18 },
    deck: { color: '#d4d6dc', metalness: 0.9, roughness: 0.26 },
    gem: '#ff4f8b',
    resin: '#5a0a26',
    glow: 0.45,
    rock: ['#20121a', '#3a1a2a', '#160b12'],
    ruby: ['#ff8fb3', '#a3123f', '#46061b'],
    trim: '#dfe6ee',
    lamp: '#ffc2d6',
  },
];

/** a cut gem seen from the front: hexagonal outline with facets */
export function gem(g: CanvasRenderingContext2D, x: number, y: number, r: number, c: [string, string, string], rot = 0) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  const pts = [0, 1, 2, 3, 4, 5].map((k) => [Math.cos((k / 6) * Math.PI * 2 - Math.PI / 2) * r, Math.sin((k / 6) * Math.PI * 2 - Math.PI / 2) * r]);
  const gr = g.createLinearGradient(-r, -r, r, r);
  gr.addColorStop(0, c[0]);
  gr.addColorStop(0.5, c[1]);
  gr.addColorStop(1, c[2]);
  g.fillStyle = gr;
  g.beginPath();
  pts.forEach(([px, py], k) => (k ? g.lineTo(px, py) : g.moveTo(px, py)));
  g.closePath();
  g.fill();
  // facets: inner hexagon and spokes
  g.strokeStyle = 'rgba(255,255,255,0.35)';
  g.lineWidth = Math.max(1, r * 0.06);
  g.beginPath();
  pts.forEach(([px, py], k) => (k ? g.lineTo(px * 0.5, py * 0.5) : g.moveTo(px * 0.5, py * 0.5)));
  g.closePath();
  g.stroke();
  for (const [px, py] of pts) {
    g.beginPath();
    g.moveTo(px * 0.5, py * 0.5);
    g.lineTo(px, py);
    g.stroke();
  }
  g.fillStyle = 'rgba(255,255,255,0.45)';
  g.beginPath();
  g.moveTo(pts[5][0] * 0.5, pts[5][1] * 0.5);
  g.lineTo(pts[0][0] * 0.5, pts[0][1] * 0.5);
  g.lineTo(pts[0][0], pts[0][1]);
  g.lineTo(pts[5][0], pts[5][1]);
  g.closePath();
  g.fill();
  g.restore();
}

/** colours washed over the shared pictures: [blend, colour] in order, for each theme */
const WASH: Record<string, [GlobalCompositeOperation, string][]> = {
  A: [],
  B: [['soft-light', '#ffb03a99']],
  C: [['hue', '#e0307a8c'], ['soft-light', '#ffd0e866']],
};

/**
 * The machine's name as cut letters: the first stands largest and the rest step around it, close enough to
 * touch, the way most name plates are lettered (docs/research/lettering.md). `width` is the width of the name.
 */
const NAME: [string, number, number][] = [['紅', 1.2, 0.02], ['玉', 0.9, 0.09], ['坑', 1.04, -0.02], ['道', 0.96, 0.07]];
function title(g: Pen, x: number, y: number, width: number) {
  const tight = 0.93;
  const em = width / NAME.reduce((n, [, k]) => n + k * tight, 0);
  g.save();
  g.translate(x - width / 2, y);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const each = (paint: (c: string, size: number) => void) => {
    let at = 0;
    for (const [c, k, drop] of NAME) {
      g.save();
      g.translate(at + (k * tight * em) / 2, drop * em);
      g.font = `400 ${k * em}px Shaft, serif`;
      paint(c, k * em);
      g.restore();
      at += k * tight * em;
    }
  };
  const edge = (color: string | CanvasGradient, weight: number, lift = 0) => each((c) => {
    g.strokeStyle = color;
    g.lineWidth = em * weight;
    g.strokeText(c, 0, em * lift);
  });
  g.save();
  g.shadowColor = '#ff2038';
  g.shadowBlur = em * 1.2;
  edge('#160007', 0.3, 0.05);
  g.restore();
  edge(gradient(g, -em * 0.6, em * 1.2, gold), 0.2);
  edge('#2a0009', 0.12);
  each((c, size) => {
    g.fillStyle = gradient(g, -size / 2, size, ['#fffbe0', '#ffd25a', '#fff2bd', '#ff8a3c', '#e8142e']);
    g.fillText(c, 0, 0);
  });
  g.restore();
}

/** the name in Latin capitals under it, in the same face */
function latin(g: Pen, x: number, y: number, size: number, gap: number) {
  g.save();
  g.letterSpacing = `${gap}px`;
  g.font = `400 ${size}px Shaft, serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  g.strokeStyle = '#160007';
  g.lineWidth = size * 0.3;
  g.strokeText('RUBY SHAFT', x + gap / 2, y);
  g.fillStyle = '#ffe2b0';
  g.fillText('RUBY SHAFT', x + gap / 2, y);
  g.restore();
}

/** what each combination pays, small along the foot of the lower panel */
function paytable(g: Pen, pays: PayTable, icons: Map<string, HTMLImageElement>, x: number, y: number) {
  const [w, h] = [68, 11.5];
  const rows = Math.ceil(pays.rows.length / 3);
  band(g, x, y, 3 * w + 6, rows * h + 4, '#12030ad9', '#d9a552');
  pays.rows.forEach(([ids, text], i) => {
    const left = x + 4 + Math.floor(i / rows) * w;
    const top = y + 2 + (i % rows) * h;
    ids.forEach((id, k) => {
      if (id) g.drawImage(icons.get(id)!, left + k * 14.6, top + 2.6, 14, 14 / 2.4);
      else label(g, 'ANY', left + k * 14.6 + 7, top + h / 2, 4, 12, '#c9b3ac');
    });
    label(g, text, left + 54, top + h / 2 + 0.2, text.length > 3 ? 4.6 : 6.6, 19, '#fff2cf');
  });
}

async function panels(theme: number, pays: PayTable, size: PanelSizes): Promise<PanelArt> {
  const t = RUBY_THEMES[theme];
  const [mine, plate] = await Promise.all([image('/panels/ruby-lower.webp'), image('/panels/ruby-sign.webp')]);
  const icons = new Map(await Promise.all(Object.entries(RUBY_SYMBOLS).map(async ([id, svg]) =>
    [id, await image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg))] as const)));
  const panel = ([w, h]: [number, number], density: number, art: HTMLImageElement, paint: (g: Pen) => void) => {
    const c = document.createElement('canvas');
    c.width = w * density;
    c.height = h * density;
    const g = c.getContext('2d')!;
    g.scale(density, density);
    const k = Math.max(w / art.width, h / art.height);
    g.drawImage(art, (w - art.width * k) / 2, (h - art.height * k) / 2, art.width * k, art.height * k);
    for (const [blend, color] of WASH[t.id]) {
      g.globalCompositeOperation = blend;
      // over the dark field only: the faces on the right keep their own colours
      const fade = g.createLinearGradient(0, 0, w, 0);
      fade.addColorStop(0.42, color);
      fade.addColorStop(0.62, art === mine ? color.slice(0, 7) + '00' : color);
      g.fillStyle = fade;
      g.fillRect(0, 0, w, h);
    }
    g.globalCompositeOperation = 'source-over';
    paint(g);
    return c;
  };
  const [tw, th] = size.top;
  const [, lh] = size.lower;
  return {
    top: panel(size.top, PRINT_DENSITY, plate, (g) => {
      title(g, tw / 2, th * 0.4, 124);
      latin(g, tw / 2, th * 0.8, 5.4, 2);
    }),
    // the screen takes the place of the print around the reels
    reel: document.createElement('canvas'),
    lower: panel(size.lower, PRINT_DENSITY, mine, (g) => {
      title(g, 116, 50, 206);
      latin(g, 116, 95, 9, 4.4);
      paytable(g, pays, icons, 13, lh - 46);
      label(g, pays.note, 118, lh - 14.5, 4, 206, '#e9d3bd');
      label(g, '長時間、同じ光を見続けないでください', 118, lh - 8, 3, 206, '#bfa497');
    }),
  };
}

export const M2_SKIN: Skin = {
  id: 'm2',
  layout: 'lcd',
  chassis: LCD_CHASSIS,
  themes: RUBY_THEMES,
  symbols: RUBY_SYMBOLS,
  cell: [480, 200],
  lamp: false,
  panels,
};
