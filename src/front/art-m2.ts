/**
 * Artwork for machine #2 「紅玉坑道」 (RUBY SHAFT): a ruby mine, red-based colours. Original artwork,
 * drawn on canvases and as SVG.
 */
import { printPanels } from './print.ts';
import type { PanelArt, Skin, SkinTheme } from './skin.ts';
import { MINE_SYMBOLS as M2_SYMBOLS } from './symbols.ts';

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
    glow: 0.45,
    rock: ['#20121a', '#3a1a2a', '#160b12'],
    ruby: ['#ff8fb3', '#a3123f', '#46061b'],
    trim: '#dfe6ee',
    lamp: '#ffc2d6',
  },
];

export { M2_SYMBOLS };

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

/** LCD rectangle inside the top area, in millimetres of the cabinet (x centred, y up) */
export const LCD_RECT = { x0: -156, x1: 156, y0: 134, y1: 350 };

export const M2_SKIN: Skin = {
  id: 'm2',
  layout: 'lcd',
  themes: RUBY_THEMES,
  symbols: M2_SYMBOLS,
  lamp: false,
  async panels(i, pays, s): Promise<PanelArt> {
    const t = RUBY_THEMES[i];
    return printPanels(s, pays, M2_SYMBOLS, { ruby: true, variant: t.id, accent: t.gem });
  },
};
