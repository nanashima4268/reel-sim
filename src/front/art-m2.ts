/**
 * Artwork for machine #2 「紅玉坑道」 (RUBY SHAFT): a ruby mine, red-based colours. Original artwork,
 * drawn on canvases and as SVG.
 */
import type { PayTable } from './art.ts';
import type { PanelArt, Skin, SkinTheme } from './skin.ts';
import { SYMBOL_SVG } from './symbols.ts';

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

const svg = (body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="400" height="200">${body}</svg>`;

/** Machine #2 symbols: a faceted ruby 7 and a gold ingot BAR; the common fruit keep machine #1's art. */
export const M2_SYMBOLS: Record<string, string> = {
  ...SYMBOL_SVG,
  '7': svg(`
    <defs>
      <linearGradient id="r" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ff8a96"/><stop offset=".45" stop-color="#e0142e"/><stop offset="1" stop-color="#6a0012"/></linearGradient>
      <linearGradient id="e" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3c4"/><stop offset="1" stop-color="#b8860b"/></linearGradient>
    </defs>
    <path d="M66 12 H136 L136 26 C118 44 108 64 103 90 H78 C83 64 95 44 112 30 H66 Z" fill="url(#r)" stroke="url(#e)" stroke-width="6" stroke-linejoin="round"/>
    <path d="M72 18 L130 18 L112 30 Z" fill="#fff" opacity=".35"/>
    <path d="M112 30 L103 90 L96 60 Z" fill="#3a0008" opacity=".35"/>
    <path d="M86 70 L103 90 L80 88 Z" fill="#ffffff" opacity=".18"/>`),
  BR: svg(`
    <defs><linearGradient id="i" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff0b0"/><stop offset=".5" stop-color="#e0a82e"/><stop offset="1" stop-color="#8a5a08"/></linearGradient></defs>
    <path d="M56 30 H144 L156 72 H44 Z" fill="url(#i)" stroke="#5a3a00" stroke-width="3" stroke-linejoin="round"/>
    <path d="M60 34 H140 L144 44 H56 Z" fill="#fff" opacity=".35"/>
    <text x="100" y="66" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="26" fill="#5a1000" text-anchor="middle" letter-spacing="4">BAR</text>`),
};

const PX = 3;
const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return { c, g: c.getContext('2d')! };
};

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
}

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

/** rough rock wall with ruby veins */
export function rock(g: CanvasRenderingContext2D, w: number, h: number, t: RubyTheme, seed: number, veins = 1) {
  const gr = g.createLinearGradient(0, 0, 0, h);
  t.rock.forEach((c, i) => gr.addColorStop(i / (t.rock.length - 1), c));
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const r = rng(seed);
  // stone blocks
  for (let i = 0; i < 60; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = (0.04 + r() * 0.1) * Math.min(w, h);
    g.fillStyle = `rgba(${r() < 0.5 ? '255,255,255' : '0,0,0'},${0.03 + r() * 0.05})`;
    g.beginPath();
    const k = 5 + Math.floor(r() * 3);
    for (let j = 0; j < k; j++) {
      const a = (j / k) * Math.PI * 2;
      const d = s * (0.6 + r() * 0.4);
      if (j) g.lineTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
      else g.moveTo(x + Math.cos(a) * d, y + Math.sin(a) * d);
    }
    g.fill();
  }
  // veins
  g.lineCap = 'round';
  for (let v = 0; v < 5 * veins; v++) {
    let x = r() * w;
    let y = r() * h;
    g.strokeStyle = t.ruby[1];
    g.globalAlpha = 0.5;
    g.lineWidth = 1 + r() * 3;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 6; k++) {
      x += (r() - 0.5) * w * 0.15;
      y += (r() - 0.3) * h * 0.12;
      g.lineTo(x, y);
    }
    g.stroke();
    g.globalAlpha = 1;
    gem(g, x, y, 4 + r() * 8, t.ruby, r());
  }
}

export function logo(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: RubyTheme) {
  g.save();
  g.translate(cx, cy);
  g.font = `900 ${size}px "Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = '紅玉坑道';
  const fit = Math.min(1, (g.canvas.width * 0.6) / g.measureText(text).width);
  g.scale(fit, fit);
  g.lineJoin = 'round';
  g.lineWidth = size * 0.22;
  g.strokeStyle = '#1a0004';
  g.strokeText(text, 0, 0);
  g.lineWidth = size * 0.1;
  g.strokeStyle = t.trim;
  g.strokeText(text, 0, 0);
  const gr = g.createLinearGradient(0, -size / 2, 0, size / 2);
  gr.addColorStop(0, t.ruby[0]);
  gr.addColorStop(0.55, t.ruby[1]);
  gr.addColorStop(1, t.ruby[2]);
  g.fillStyle = gr;
  g.fillText(text, 0, 0);
  g.restore();
  g.save();
  g.font = `900 ${size * 0.3}px "Arial Black",Arial,sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = t.trim;
  g.fillText('R U B Y   S H A F T', cx, cy + size * 0.72);
  g.restore();
}

const loadImg = (s: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(s)}`;
  });

/** LCD rectangle inside the top area, in millimetres of the cabinet (x centred, y up) */
export const LCD_RECT = { x0: -156, x1: 156, y0: 134, y1: 350 };

/** top area (above the reels): metal-framed bezel around the LCD, logo strip below it */
function topArea(t: RubyTheme, wMm: number, hMm: number, y0Mm: number): HTMLCanvasElement {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  rock(g, c.width, c.height, t, 5, 0.6);
  // LCD opening (the screen mesh covers it; drawn dark so a gap never shows)
  const toPx = (xMm: number, yMm: number) => [(xMm + wMm / 2) * PX, (y0Mm + hMm - yMm) * PX];
  const [lx0, ly0] = toPx(LCD_RECT.x0 - 3, LCD_RECT.y1 + 3);
  const [lx1, ly1] = toPx(LCD_RECT.x1 + 3, LCD_RECT.y0 - 3);
  g.fillStyle = t.trim;
  g.fillRect(lx0 - 6, ly0 - 6, lx1 - lx0 + 12, ly1 - ly0 + 12);
  g.fillStyle = '#050304';
  g.fillRect(lx0, ly0, lx1 - lx0, ly1 - ly0);
  // logo strip
  const stripH = c.height - ly1 - 6;
  g.fillStyle = 'rgba(0,0,0,0.45)';
  g.fillRect(0, ly1 + 6, c.width, stripH);
  logo(g, c.width / 2, ly1 + 6 + stripH * 0.4, stripH * 0.55, t);
  for (const sx of [0.12, 0.88]) gem(g, c.width * sx, ly1 + 6 + stripH / 2, stripH * 0.32, t.ruby, 0.2);
  return c;
}

function reelArea(t: RubyTheme, wMm: number, hMm: number): HTMLCanvasElement {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  rock(g, c.width, c.height, t, 23, 0.8);
  g.fillStyle = 'rgba(0,0,0,0.4)';
  g.fillRect(0, c.height * 0.8, c.width, c.height * 0.2);
  g.fillStyle = t.ruby[1];
  g.fillRect(0, c.height * 0.8, c.width, 4);
  return c;
}

async function lowerArea(t: RubyTheme, wMm: number, hMm: number, table: PayTable, symbols: Record<string, string>): Promise<HTMLCanvasElement> {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  rock(g, c.width, c.height, t, 41, 0.5);
  // pay table card
  const pad = 18;
  const cardH = c.height * 0.62;
  g.fillStyle = 'rgba(12,4,6,0.82)';
  g.fillRect(pad, pad, c.width - pad * 2, cardH);
  g.strokeStyle = t.trim;
  g.lineWidth = 4;
  g.strokeRect(pad, pad, c.width - pad * 2, cardH);
  const imgs: Record<string, HTMLImageElement> = {};
  for (const id of new Set(table.rows.flatMap(([s]) => s).filter(Boolean))) imgs[id] = await loadImg(symbols[id]);
  const perCol = Math.ceil(table.rows.length / 2);
  const colW = (c.width - pad * 2) / 2;
  const rowH = (cardH - 20) / perCol;
  table.rows.forEach(([syms, label], i) => {
    const col = Math.floor(i / perCol);
    const x0 = pad + 14 + col * colW;
    const y0 = pad + 10 + (i % perCol) * rowH;
    const iw = Math.min(rowH * 1.2, colW * 0.2);
    syms.forEach((s, k) => {
      if (s) g.drawImage(imgs[s], x0 + k * iw, y0, iw, iw / 2);
      else {
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.font = `900 ${rowH * 0.3}px sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText('ANY', x0 + k * iw + iw / 2, y0 + iw / 4);
        g.font = `900 ${rowH * 0.3}px sans-serif`;
      }
    });
    const room = colW - 3 * iw - 44;
    let fs = rowH * 0.34;
    g.font = `900 ${fs}px "Arial Black",Arial,"Hiragino Sans",sans-serif`;
    const tw = g.measureText(label).width;
    if (tw > room) fs *= room / tw;
    g.font = `900 ${fs}px "Arial Black",Arial,"Hiragino Sans",sans-serif`;
    g.textAlign = 'right';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText(label, x0 + colW - 30, y0 + iw / 4);
  });
  g.font = `700 ${rowH * 0.3}px "Hiragino Sans",sans-serif`;
  g.fillStyle = 'rgba(255,255,255,0.65)';
  g.textAlign = 'right';
  g.textBaseline = 'alphabetic';
  g.fillText(table.note, c.width - pad - 12, pad + cardH - 10);
  logo(g, c.width / 2, pad + cardH + (c.height - cardH - pad) * 0.42, (c.height - cardH - pad) * 0.42, t);
  return c;
}

export const M2_SKIN: Skin = {
  id: 'm2',
  layout: 'lcd',
  themes: RUBY_THEMES,
  symbols: M2_SYMBOLS,
  lamp: false,
  async panels(i, pays, s): Promise<PanelArt> {
    const t = RUBY_THEMES[i];
    // the LCD layout's top area spans the normal layout's top and pay panels
    const topH = s.top[1] + s.pay[1] + 6;
    return {
      top: topArea(t, s.top[0], topH, 112),
      reel: reelArea(t, ...s.reel),
      lower: await lowerArea(t, ...s.lower, pays, M2_SYMBOLS),
    };
  },
};
