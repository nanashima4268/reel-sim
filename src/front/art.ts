/** Printed panel artwork for "ラッキースワロー", drawn on canvases. Original artwork. */
import { SYMBOL_SVG } from './symbols.ts';

export interface Theme {
  id: string;
  name: string;
  frame: { color: string; metalness: number; roughness: number };
  deck: { color: string; metalness: number; roughness: number };
  /** sky gradient top -> bottom */
  sky: string[];
  cloud: string;
  bird: string;
  accent: string;
  accent2: string;
  logoFill: string[];
  logoStroke: string;
  gem: string;
  sparkle: string;
  /** backlight strength of printed panels */
  glow: number;
}

export const THEMES: Theme[] = [
  {
    id: 'A',
    name: '銀メッキ＋青空と赤',
    frame: { color: '#e4e6ea', metalness: 1, roughness: 0.18 },
    deck: { color: '#cfd2d8', metalness: 0.9, roughness: 0.28 },
    sky: ['#0a5fd8', '#2f9bff', '#8fd3ff'],
    cloud: 'rgba(255,255,255,0.92)',
    bird: '#10264f',
    accent: '#e3102c',
    accent2: '#ffd400',
    logoFill: ['#fff7b0', '#ffd400', '#ff8a00'],
    logoStroke: '#b0001c',
    gem: '#ff4466',
    sparkle: '#ffffff',
    glow: 0.5,
  },
  {
    id: 'B',
    name: 'ガンメタ＋夜空の紺と金',
    frame: { color: '#4a4d55', metalness: 1, roughness: 0.3 },
    deck: { color: '#3a3c43', metalness: 0.9, roughness: 0.35 },
    sky: ['#050b2a', '#13246a', '#3b3f9e'],
    cloud: 'rgba(160,170,255,0.25)',
    bird: '#f2c14e',
    accent: '#f2c14e',
    accent2: '#ff5a7a',
    logoFill: ['#fff4cc', '#f2c14e', '#b07a12'],
    logoStroke: '#1a1440',
    gem: '#ffcc33',
    sparkle: '#fff2b0',
    glow: 0.6,
  },
  {
    id: 'C',
    name: '白パール＋桜色と若草',
    frame: { color: '#f6f3ee', metalness: 0.35, roughness: 0.2 },
    deck: { color: '#ece8e2', metalness: 0.3, roughness: 0.3 },
    sky: ['#ff6fa8', '#ffb3d1', '#c9ee9f'],
    cloud: 'rgba(255,255,255,0.85)',
    bird: '#2b2f5a',
    accent: '#6cc04a',
    accent2: '#ff5c9d',
    logoFill: ['#ffffff', '#fff0a8', '#ffb2d0'],
    logoStroke: '#c2185b',
    gem: '#7ee06a',
    sparkle: '#ffffff',
    glow: 0.25,
  },
];

/** swallow silhouette, unit size ~2 wide, nose at +x. Returns path commands usable by canvas and THREE.Shape. */
export function swallowPath(p: { moveTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void; lineTo(x: number, y: number): void }) {
  // top view of a swallow: small head, long scythe wings, long forked tail. Nose at +x, ~2 units wide.
  p.moveTo(1.0, 0);
  p.bezierCurveTo(0.97, 0.13, 0.78, 0.18, 0.55, 0.14);
  p.bezierCurveTo(0.3, 0.45, -0.1, 0.85, -0.75, 1.0);
  p.bezierCurveTo(-0.45, 0.65, -0.15, 0.32, 0.0, 0.12);
  p.bezierCurveTo(-0.2, 0.1, -0.35, 0.08, -0.45, 0.06);
  p.lineTo(-1.25, 0.5);
  p.lineTo(-0.7, 0);
  p.lineTo(-1.25, -0.5);
  p.lineTo(-0.45, -0.06);
  p.bezierCurveTo(-0.35, -0.08, -0.2, -0.1, 0.0, -0.12);
  p.bezierCurveTo(-0.15, -0.32, -0.45, -0.65, -0.75, -1.0);
  p.bezierCurveTo(-0.1, -0.85, 0.3, -0.45, 0.55, -0.14);
  p.bezierCurveTo(0.78, -0.18, 0.97, -0.13, 1.0, 0);
}

function bird(g: CanvasRenderingContext2D, x: number, y: number, s: number, rot: number, color: string) {
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  g.scale(s, -s);
  g.beginPath();
  swallowPath(g);
  g.closePath();
  g.fillStyle = color;
  g.fill();
  g.restore();
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9) >>> 0) / 4294967296);
}

function sky(g: CanvasRenderingContext2D, w: number, h: number, t: Theme, seed: number) {
  const gr = g.createLinearGradient(0, 0, 0, h);
  t.sky.forEach((c, i) => gr.addColorStop(i / (t.sky.length - 1), c));
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
  const r = rng(seed);
  // sun burst
  g.save();
  g.globalAlpha = 0.18;
  g.translate(w * 0.8, h * 0.2);
  for (let i = 0; i < 18; i++) {
    g.rotate((Math.PI * 2) / 18);
    g.fillStyle = t.sparkle;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(w, -w * 0.05);
    g.lineTo(w, w * 0.05);
    g.fill();
  }
  g.restore();
  // clouds
  g.fillStyle = t.cloud;
  for (let i = 0; i < 9; i++) {
    const cx = r() * w;
    const cy = h * (0.35 + r() * 0.65);
    const s = (0.06 + r() * 0.08) * w;
    for (let k = 0; k < 5; k++) {
      g.beginPath();
      g.ellipse(cx + (k - 2) * s * 0.6, cy - Math.sin((k / 4) * Math.PI) * s * 0.35, s * 0.5, s * 0.38, 0, 0, Math.PI * 2);
      g.fill();
    }
  }
  // sparkles
  for (let i = 0; i < 40; i++) {
    const x = r() * w;
    const y = r() * h;
    const s = 2 + r() * 6;
    g.fillStyle = t.sparkle;
    g.globalAlpha = 0.5 + r() * 0.5;
    g.beginPath();
    g.moveTo(x, y - s * 2);
    g.lineTo(x + s * 0.4, y);
    g.lineTo(x, y + s * 2);
    g.lineTo(x - s * 0.4, y);
    g.fill();
    g.globalAlpha = 1;
  }
}

function logo(g: CanvasRenderingContext2D, cx: number, cy: number, size: number, t: Theme) {
  g.save();
  g.translate(cx, cy);
  g.transform(1, 0, -0.18, 1, 0, 0); // italic slant
  g.font = `900 ${size}px "Hiragino Sans","Hiragino Kaku Gothic ProN","Noto Sans JP",sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const text = 'ラッキースワロー';
  const maxW = g.canvas.width * 0.86;
  const fit = Math.min(1, maxW / (g.measureText(text).width + size * 0.3));
  g.scale(fit, fit);
  g.lineJoin = 'round';
  g.lineWidth = size * 0.28;
  g.strokeStyle = '#ffffff';
  g.strokeText(text, 0, 0);
  g.lineWidth = size * 0.16;
  g.strokeStyle = t.logoStroke;
  g.strokeText(text, 0, 0);
  const gr = g.createLinearGradient(0, -size / 2, 0, size / 2);
  t.logoFill.forEach((c, i) => gr.addColorStop(i / (t.logoFill.length - 1), c));
  g.fillStyle = gr;
  g.fillText(text, 0, 0);
  g.font = `900 ${size * 0.32}px "Arial Black",Arial,sans-serif`;
  g.lineWidth = size * 0.08;
  g.strokeStyle = t.logoStroke;
  g.strokeText('LUCKY  SWALLOW', 0, size * 0.78);
  g.fillStyle = '#ffffff';
  g.fillText('LUCKY  SWALLOW', 0, size * 0.78);
  g.restore();
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
};

/** px per mm for panel art */
const PX = 3;

export function topPanel(t: Theme, wMm: number, hMm: number): HTMLCanvasElement {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  sky(g, c.width, c.height, t, 11);
  for (let i = 0; i < 5; i++) bird(g, c.width * (0.12 + i * 0.19), c.height * (0.2 + (i % 2) * 0.12), 26 + i * 4, -0.2 + i * 0.08, t.bird);
  logo(g, c.width / 2, c.height * 0.55, c.height * 0.3, t);
  return c;
}

export function lowerPanel(t: Theme, wMm: number, hMm: number): HTMLCanvasElement {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  sky(g, c.width, c.height, t, 29);
  bird(g, c.width * 0.72, c.height * 0.3, c.height * 0.2, -0.25, t.bird);
  bird(g, c.width * 0.2, c.height * 0.22, c.height * 0.1, -0.1, t.bird);
  // accent ribbon
  g.fillStyle = t.accent;
  g.beginPath();
  g.moveTo(0, c.height * 0.78);
  g.bezierCurveTo(c.width * 0.3, c.height * 0.62, c.width * 0.7, c.height * 0.95, c.width, c.height * 0.74);
  g.lineTo(c.width, c.height);
  g.lineTo(0, c.height);
  g.fill();
  logo(g, c.width / 2, c.height * 0.52, c.height * 0.2, t);
  return c;
}

export function reelPanel(t: Theme, wMm: number, hMm: number): HTMLCanvasElement {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  sky(g, c.width, c.height, t, 47);
  for (let i = 0; i < 4; i++) bird(g, c.width * (0.08 + i * 0.28), c.height * 0.08, 18, 0.1, t.bird);
  // band behind the lamp / displays
  g.fillStyle = 'rgba(0,0,0,0.35)';
  g.fillRect(0, c.height * 0.8, c.width, c.height * 0.2);
  g.fillStyle = t.accent;
  g.fillRect(0, c.height * 0.8, c.width, 4 * PX / 3);
  return c;
}

const loadImg = (svg: string) =>
  new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = rej;
    i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  });

export async function payPanel(t: Theme, wMm: number, hMm: number, pays: Record<string, string>): Promise<HTMLCanvasElement> {
  const { c, g } = canvasOf(wMm * PX, hMm * PX);
  const gr = g.createLinearGradient(0, 0, 0, c.height);
  gr.addColorStop(0, '#120a18');
  gr.addColorStop(1, '#241433');
  g.fillStyle = gr;
  g.fillRect(0, 0, c.width, c.height);
  g.strokeStyle = t.accent2;
  g.lineWidth = 4;
  g.strokeRect(8, 8, c.width - 16, c.height - 16);
  const rows: [string[], string][] = [
    [['7', '7', '7'], 'BIG BONUS'],
    [['7', '7', 'BR'], 'REG BONUS'],
    [['BL', 'BL', 'BL'], pays.BL],
    [['PL', 'PL', 'PL'], pays.PL],
    [['SU', 'SU', 'SU'], pays.SU],
    [['CH', '', ''], pays.CH],
    [['RP', 'RP', 'RP'], 'REPLAY'],
  ];
  const imgs: Record<string, HTMLImageElement> = {};
  for (const id of Object.keys(SYMBOL_SVG)) imgs[id] = await loadImg(SYMBOL_SVG[id]);
  const colW = c.width / 2;
  const rowH = (c.height - 30) / 4;
  rows.forEach(([syms, label], i) => {
    const col = i < 4 ? 0 : 1;
    const row = i < 4 ? i : i - 4;
    const x0 = 20 + col * colW;
    const y0 = 15 + row * rowH;
    const iw = rowH * 1.1;
    syms.forEach((s, k) => {
      if (s) g.drawImage(imgs[s], x0 + k * iw, y0 + rowH * 0.12, iw, iw / 2);
      else {
        g.fillStyle = 'rgba(255,255,255,0.45)';
        g.font = `900 ${rowH * 0.3}px sans-serif`;
        g.textBaseline = 'middle';
        g.textAlign = 'center';
        g.fillText('ANY', x0 + k * iw + iw / 2, y0 + rowH * 0.4);
        g.textAlign = 'left';
      }
    });
    g.font = `900 ${rowH * 0.36}px "Arial Black",Arial,sans-serif`;
    g.textBaseline = 'middle';
    g.textAlign = 'right';
    g.fillStyle = label.includes('BONUS') ? t.accent2 : '#ffffff';
    g.fillText(label, x0 + colW - 36, y0 + rowH * 0.4);
    g.textAlign = 'left';
  });
  g.font = `700 ${rowH * 0.3}px sans-serif`;
  g.fillStyle = 'rgba(255,255,255,0.6)';
  g.textAlign = 'right';
  g.fillText('3枚掛け・5ライン', c.width - 24, c.height - 18);
  return c;
}

/** small lamp plate text (BET lamps etc.) */
export function plate(text: string): HTMLCanvasElement {
  const { c, g } = canvasOf(200, 64);
  g.fillStyle = '#1a0d0d';
  g.fillRect(0, 0, 200, 64);
  g.font = '900 30px "Arial Black",Arial,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(text, 100, 34);
  return c;
}
