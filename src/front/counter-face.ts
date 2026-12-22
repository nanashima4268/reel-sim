/**
 * The counter's front face as one canvas: printed mask (labels, window frames), the 7-segment
 * windows and the number plate. Laid out in millimetres on the 460 × 206 face
 * (docs/specs/counter.md); the 3D front panel maps this canvas onto its glass.
 * Digit geometry is measured from a full-size catalog print (docs/research/counter.md):
 * width 0.596 h, segment 0.173 h, 45° gaps of 0.034 h, outer corners rounded by one segment.
 */
import { count, hitName, type CounterType, type Day, type HitKind } from './counter-data.ts';

export const FACE_W = 460;
export const FACE_H = 206;
/** canvas pixels per millimetre */
export const FACE_PX = 4;
/** opening for the LCD (its black bezel) and the LCD's active area, in face millimetres from the top-left */
export const LCD_OPEN = { x: 268, y: 40, w: 168, h: 100 };
export const LCD_ACTIVE = { x: 275, y: 46.5, w: 154.08, h: 85.92 };
/** call button and the five keys under the LCD (face millimetres) */
export const CALL_RECT = { x: 20, y: 112, w: 56, h: 56 };
export const KEY_RECTS = ['menu', 'left', 'right', 'ok', 'back'].map((id, i) => ({ id, x: 268 + i * 36.5, y: 150, w: 22, h: 20 }));

const ASPECT = 0.596;
const THICK = 0.173;
const GAP = 0.034;
/** lit segments are drawn in these colours; unlit ones as a dark grey seen through the smoked panel (≈12 %) */
const OFF = '#1f1f1f';
const COLOR = { red: '#ff2a1c', yellow: '#ffc417', green: '#3ee052', orange: '#ff8a12' };

type Pt = [number, number];
/** shrink a convex polygon by d (counter-clockwise or clockwise, either works) */
function inset(poly: Pt[], d: number): Pt[] {
  const n = poly.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1];
  const s = area > 0 ? 1 : -1;
  const lines = poly.map((p, i) => {
    const q = poly[(i + 1) % n];
    const dx = q[0] - p[0];
    const dy = q[1] - p[1];
    const len = Math.hypot(dx, dy);
    const nx = (-dy / len) * s;
    const ny = (dx / len) * s;
    return { p: [p[0] + nx * d, p[1] + ny * d] as Pt, v: [dx, dy] as Pt };
  });
  return lines.map((l, i) => {
    const m = lines[(i + n - 1) % n];
    const den = m.v[0] * l.v[1] - m.v[1] * l.v[0];
    if (Math.abs(den) < 1e-9) return l.p;
    const t = ((l.p[0] - m.p[0]) * l.v[1] - (l.p[1] - m.p[1]) * l.v[0]) / den;
    return [m.p[0] + m.v[0] * t, m.p[1] + m.v[1] * t] as Pt;
  });
}
/** segments a–g of a digit h tall, origin at its top-left */
export function segments(h: number): Record<string, Pt[]> {
  const w = h * ASPECT;
  const t = h * THICK;
  const m = h / 2;
  const raw: Record<string, Pt[]> = {
    a: [[0, 0], [w, 0], [w - t, t], [t, t]],
    d: [[t, h - t], [w - t, h - t], [w, h], [0, h]],
    f: [[0, 0], [t, t], [t, m - t / 2], [t / 2, m], [0, m - t / 2]],
    e: [[0, m + t / 2], [t / 2, m], [t, m + t / 2], [t, h - t], [0, h]],
    b: [[w, 0], [w, m - t / 2], [w - t / 2, m], [w - t, m - t / 2], [w - t, t]],
    c: [[w - t / 2, m], [w, m + t / 2], [w, h], [w - t, h - t], [w - t, m + t / 2]],
    g: [[t / 2, m], [t, m - t / 2], [w - t, m - t / 2], [w - t / 2, m], [w - t, m + t / 2], [t, m + t / 2]],
  };
  const out: Record<string, Pt[]> = {};
  for (const k in raw) out[k] = inset(raw[k], (h * GAP) / 2);
  return out;
}
const GLYPH: Record<string, string> = { '0': 'abcdef', '1': 'bc', '2': 'abged', '3': 'abgcd', '4': 'fgbc', '5': 'afgcd', '6': 'afgedc', '7': 'abc', '8': 'abcdefg', '9': 'abcdfg', '-': 'g', ' ': '' };

type C = CanvasRenderingContext2D;
/**
 * One 7-segment window of `n` digits, right-aligned value. `half` makes the leading digit a
 * narrow "1"-only position (the 2.5-digit windows). Dimensions in millimetres.
 */
export function segWindow(g: C, x: number, y: number, h: number, n: number, value: string, color: string | null, half = false) {
  const w = h * ASPECT;
  const pitch = w + h * 0.12;
  const segs = segments(h);
  const text = value.slice(-n).padStart(n, ' ');
  let cx = x;
  for (let i = 0; i < n; i++) {
    const isHalf = half && i === 0;
    const on = GLYPH[text[i]] ?? '';
    const keys = isHalf ? ['b', 'c'] : ['a', 'b', 'c', 'd', 'e', 'f', 'g'];
    const ox = isHalf ? cx - (w - h * THICK) : cx;
    g.save();
    g.translate(ox, y);
    // outer corners of the digit are rounded by about one segment width
    g.beginPath();
    g.roundRect(0, 0, w, h, h * THICK);
    g.clip();
    for (const k of keys) {
      const lit = color && on.includes(k);
      g.beginPath();
      segs[k].forEach(([px, py], j) => (j ? g.lineTo(px, py) : g.moveTo(px, py)));
      g.closePath();
      g.fillStyle = lit ? color : OFF;
      if (lit) {
        g.shadowColor = color;
        g.shadowBlur = h * 0.08;
      } else g.shadowBlur = 0;
      g.fill();
    }
    g.restore();
    cx += isHalf ? h * THICK + h * 0.12 : pitch;
  }
}

/** printed label: dim grey when off, lit in `color` when on (backlit print) */
function printLabel(g: C, s: string, x: number, y: number, size: number, on: string | null, align: CanvasTextAlign = 'left') {
  g.font = `700 ${size}px CtrGothic, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.shadowBlur = on ? size * 0.5 : 0;
  g.shadowColor = on ?? 'transparent';
  g.fillStyle = on ?? '#34343a';
  g.fillText(s, x, y);
  g.shadowBlur = 0;
}

export interface FaceModel {
  type: CounterType;
  /** 0 = today, 1 = 1日前, 2 = 2日前 */
  days: (Day | undefined)[];
  /** a bonus / AT in progress (its signal is on) */
  live: HitKind | null;
  /** the machine number on the plate */
  number: string;
  /** ms, for the colour change while a hit is live */
  now: number;
}

/** colours of the small columns: digits, and their printed label */
const SMALL: Record<HitKind, { seg: string; print: string }> = {
  BB: { seg: COLOR.red, print: '#ff6a5a' },
  RB: { seg: COLOR.yellow, print: '#ffd35a' },
  AT: { seg: COLOR.orange, print: '#ffa040' },
};

/** main window colour: fixed red / orange, changing hue while what it counts is live, yellow pulse for REG */
function mainColor(m: FaceModel): string {
  const base = m.type === 'at' ? COLOR.orange : COLOR.red;
  if (m.live === 'RB') return Math.floor(m.now / 400) % 2 ? COLOR.yellow : '#ffe58a';
  if (m.live === 'AT' && m.type === 'art') return base; // the window counts BIGs
  if (m.live) return `hsl(${Math.floor((m.now / 8) % 360)}, 100%, 58%)`;
  return base;
}

/** Draw the whole face. The canvas is FACE_W × FACE_H mm at FACE_PX px/mm. */
export function drawFace(g: C, m: FaceModel): void {
  g.save();
  g.setTransform(FACE_PX, 0, 0, FACE_PX, 0, 0);
  g.clearRect(0, 0, FACE_W, FACE_H);
  // smoked acrylic seen from the front: near black, print sits on its back
  g.fillStyle = '#060406';
  g.fillRect(0, 0, FACE_W, FACE_H);
  g.strokeStyle = '#2a2a30';
  g.lineWidth = 0.5;
  g.strokeRect(9.5, 13, 441, 183);
  // the LCD sits in an opening behind the panel
  g.clearRect(LCD_OPEN.x, LCD_OPEN.y, LCD_OPEN.w, LCD_OPEN.h);
  const today = m.days[0];
  const main: HitKind = m.type === 'at' ? 'AT' : 'BB';
  // the two small columns: BIG and REG, AT alone, or (bonus + ART) REG and ART, as the main window has the BIG
  const small = ({ normal: ['BB', 'RB'], at: ['AT', null], art: ['RB', 'AT'] } as const)[m.type];
  // number plate
  g.fillStyle = '#efefec';
  g.beginPath();
  g.roundRect(30, 40, 26, 11, 1);
  g.fill();
  g.font = '900 8px CtrRound, sans-serif';
  g.textAlign = 'center';
  g.fillStyle = '#141414';
  g.fillText(m.number, 43, 48.8);
  // main window: today's BIG or AT count, 2.5 digits
  printLabel(g, '本日', 92, 36, 5, '#ffffff');
  printLabel(g, main === 'BB' ? 'BIG' : 'AT', 106, 36, 5, mainColor(m));
  printLabel(g, '最高', 120, 36, 5, null);
  printLabel(g, '合計', 134, 36, 5, null);
  segWindow(g, 92, 43, 56, 3, today ? String(count(today, main)) : '', mainColor(m), true);
  // per-day small windows: 本日 / 1日前 / 2日前
  const colX = [202, 233];
  small.forEach((kind, k) => printLabel(g, kind ? hitName(kind, m.type) : 'REG', colX[k] + 13, 36, 4.6, kind ? SMALL[kind].print : null, 'center'));
  ['本日', '1日前', '2日前'].forEach((name, i) => {
    const y = 39 + i * 24;
    printLabel(g, name, 186, y + 2.5, 4.2, '#7fe08a');
    const d = m.days[i];
    small.forEach((kind, k) => segWindow(g, colX[k], y + 4, 18, 3, d && kind ? String(count(d, kind)) : '', kind && SMALL[kind].seg, true));
  });
  // start: games since the last hit; before the first game of the day it shows yesterday's final count
  const showPrev = (!today || today.games === 0) && !!m.days[1];
  const start = showPrev ? m.days[1]!.start : today?.start ?? 0;
  printLabel(g, '前日最終', 92, 114, 5, showPrev ? '#7cf08a' : null);
  printLabel(g, 'スタート', 116, 114, 5, showPrev ? null : '#7cf08a');
  segWindow(g, 92, 118, 34, 4, String(start), COLOR.green);
  // total games of the day
  printLabel(g, '累計', 190, 126, 5, '#ffa23a');
  printLabel(g, '合成確率', 202, 126, 5, null);
  segWindow(g, 190, 130, 20, 5, today ? String(today.games) : '0', COLOR.orange);
  g.restore();
}
