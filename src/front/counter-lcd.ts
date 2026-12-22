/**
 * The data counter's LCD, drawn on a 2D canvas. 800×480 is the standard 7-inch panel whose
 * active area (154.08×85.92 mm) matches the measured window (docs/research/counter.md).
 * The look follows what the surveyed counters share (§3, LCD section): bevelled silver blocks,
 * gradient-filled outlined numerals, coloured labels per item, a stacked-block hit history.
 * Bundled fonts (public/fonts, SIL OFL): M PLUS Rounded 1c Black, BIZ UDPGothic, Barlow Condensed.
 */
import { areaBins, bestChain, count, hitName, withToday, type CounterType, type Day, type Hit, type HitKind, odds, slumpLine } from './counter-data.ts';

/** the hall's scrolling message (a hall would set its own; this is a generic greeting) */
export const HALL_MESSAGE = '本日もご来店いただき誠にありがとうございます';
/** price label from medals lent per 1,000 yen: 50 → 20円スロ, 46 → 21.7円スロ */
export const rateLabel = (lend: number) => `${Number((1000 / lend).toFixed(1))}円スロ`;
export const LCD_W = 800;
export const LCD_H = 480;
export type LcdPage = 'main' | 'history' | 'days' | 'slump' | 'area' | 'best' | 'menu' | 'live' | 'guide';
export const MENU: { page: LcdPage; label: string }[] = [
  { page: 'main', label: 'メインデータ' },
  { page: 'history', label: '当たり履歴' },
  { page: 'days', label: '日別データ' },
  { page: 'slump', label: 'スランプグラフ' },
  { page: 'area', label: 'エリアグラフ' },
  { page: 'best', label: '過去最高' },
];

export interface LcdModel {
  type: CounterType;
  /** machine name shown in the title block */
  name: string;
  /** e.g. "20スロ" */
  rate: string;
  /** index 0 = today, 1 = 1日前 … */
  days: Day[];
  best: { hits: number; max: number; chainNet: number };
  live: Hit | null;
  page: LcdPage;
  /** which day the main / history pages show (0 = today) */
  day: number;
  /** list scroll (history columns, days columns) */
  scroll: number;
  menuIndex: number;
  message: string;
  /** ms, drives the ticker */
  now: number;
}

const F = { round: 'CtrRound', gothic: 'CtrGothic', condensed: 'CtrCondensed' };
let fontsReady = false;
/** Load the bundled fonts once (no-op where FontFace is unavailable). */
export async function loadCounterFonts(base = './fonts/'): Promise<void> {
  if (fontsReady || typeof FontFace === 'undefined') return;
  const faces = [
    new FontFace(F.round, `url(${base}ctr-round-black.woff2)`, { weight: '900' }),
    new FontFace(F.gothic, `url(${base}ctr-gothic-bold.woff2)`, { weight: '700' }),
    new FontFace(F.gothic, `url(${base}../type/bizudpgothic.woff2)`, { weight: '400' }),
    new FontFace(F.condensed, `url(${base}../type/barlowcondensed.woff2)`, { weight: '700' }),
  ];
  const fonts = typeof document === 'undefined' ? (self as unknown as { fonts: FontFaceSet }).fonts : document.fonts;
  await Promise.all(faces.map(async (f) => fonts.add(await f.load())));
  fontsReady = true;
}

type C = CanvasRenderingContext2D;
/** top / middle / bottom of a numeral's metallic fill */
type Pal = [string, string, string];
const PAL: Record<string, Pal> = {
  red: ['#ffd9d2', '#ff3b2b', '#a3000f'],
  yellow: ['#fffbd6', '#ffd21c', '#b87300'],
  cyan: ['#eafdff', '#3ccaff', '#0a59aa'],
  silver: ['#ffffff', '#c7ced8', '#5f6977'],
  gold: ['#fff7cc', '#ffbf2a', '#9a5400'],
  green: ['#eaffdc', '#52e15c', '#0b8424'],
  orange: ['#ffe7c4', '#ff9a1f', '#b04500'],
  white: ['#ffffff', '#f2f4f8', '#c9ced8'],
};
const KIND_PAL: Record<HitKind, string> = { BB: 'red', RB: 'yellow', AT: 'orange' };
const KIND_COLOR: Record<HitKind, string> = { BB: '#e3202f', RB: '#f0b414', AT: '#ff7a12' };
const shortName = (kind: HitKind, type: CounterType) => (kind === 'AT' ? hitName(kind, type) : kind);
/** title badge and its gradient, by what the counter is set to */
const BADGE: Record<CounterType, [string, string, string]> = { normal: ['ノーマル', '#ff6b6b', '#b0101c'], at: ['ATタイプ', '#ffb347', '#d45a00'], art: ['ARTタイプ', '#ffb347', '#d45a00'] };
const LABEL = { BB: '#ff5a4e', RB: '#ffd23a', AT: '#ffa03a', odds: '#7fe0ff', total: '#7cf08a', diff: '#e6ebf2', best: '#ffd36a', text: '#ffffff', dim: '#9aa6bf' };
/** colours for day headers: today, 1日前, 2日前, 3日前, older */
const DAY_COLOR = ['#e0303c', '#d9a514', '#2fae4a', '#2f6fe0', '#9a5fe0', '#6b7285', '#6b7285'];
export const dayName = (k: number) => (k === 0 ? '本日' : `${k}日前`);

// ---------- primitives
function rr(g: C, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
/** a bevelled data block: silver rim, dark inner field */
function block(g: C, x: number, y: number, w: number, h: number) {
  const rim = g.createLinearGradient(0, y, 0, y + h);
  rim.addColorStop(0, '#f1f4f8');
  rim.addColorStop(0.5, '#9aa3b2');
  rim.addColorStop(1, '#d9dee6');
  rr(g, x, y, w, h, 4);
  g.fillStyle = rim;
  g.fill();
  rr(g, x + 2, y + 2, w - 4, h - 4, 3);
  g.fillStyle = '#05070d';
  g.fill();
  const f = g.createLinearGradient(0, y, 0, y + h);
  f.addColorStop(0, 'rgba(40,58,104,0.92)');
  f.addColorStop(0.55, 'rgba(14,22,48,0.92)');
  f.addColorStop(1, 'rgba(8,12,28,0.92)');
  rr(g, x + 3, y + 3, w - 6, h - 6, 2);
  g.fillStyle = f;
  g.fill();
}
/** label text: gothic bold with a dark outline */
function label(g: C, s: string, x: number, y: number, size: number, color: string, align: CanvasTextAlign = 'left', weight = 700) {
  g.font = `${weight} ${size}px ${F.gothic}, sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  g.lineWidth = Math.max(2, size * 0.2);
  g.strokeStyle = 'rgba(0,0,0,0.9)';
  g.strokeText(s, x, y);
  g.fillStyle = color;
  g.fillText(s, x, y);
}
type Sheet = HTMLCanvasElement | OffscreenCanvas;
/** off-screen canvas, in the page or in a worker */
const sheet = (): Sheet => (typeof document === 'undefined' ? new OffscreenCanvas(1, 1) : document.createElement('canvas'));
let scratch: Sheet | null = null;
/**
 * A display numeral: white outer rim, dark outline, metallic gradient, gloss on the upper half.
 * `font` picks the rounded black face or the condensed face.
 */
function numeral(g: C, s: string, x: number, y: number, size: number, pal: Pal, align: CanvasTextAlign = 'right', font: 'round' | 'condensed' = 'round') {
  const fam = font === 'round' ? `900 ${size}px ${F.round}, sans-serif` : `700 ${size}px ${F.condensed}, sans-serif`;
  g.font = fam;
  const w = Math.ceil(g.measureText(s).width + size * 0.5);
  const h = Math.ceil(size * 1.35);
  scratch ??= sheet();
  const c = scratch;
  c.width = Math.max(c.width, w);
  c.height = Math.max(c.height, h);
  const o = c.getContext('2d') as C;
  o.clearRect(0, 0, c.width, c.height);
  o.font = fam;
  o.textAlign = 'left';
  o.textBaseline = 'alphabetic';
  o.lineJoin = 'round';
  const bx = size * 0.25;
  const by = size * 1.08;
  o.lineWidth = size * 0.2;
  o.strokeStyle = 'rgba(255,255,255,0.9)';
  o.strokeText(s, bx, by);
  o.lineWidth = size * 0.11;
  o.strokeStyle = '#0b0c10';
  o.strokeText(s, bx, by);
  const top = by - size * 0.78;
  const gr = o.createLinearGradient(0, top, 0, by);
  gr.addColorStop(0, pal[0]);
  gr.addColorStop(0.42, pal[1]);
  gr.addColorStop(0.56, pal[2]);
  gr.addColorStop(0.82, pal[1]);
  gr.addColorStop(1, pal[0]);
  o.fillStyle = gr;
  o.fillText(s, bx, by);
  o.globalCompositeOperation = 'source-atop';
  const gl = o.createLinearGradient(0, top, 0, top + size * 0.4);
  gl.addColorStop(0, 'rgba(255,255,255,0.55)');
  gl.addColorStop(1, 'rgba(255,255,255,0)');
  o.fillStyle = gl;
  o.fillRect(0, top - size * 0.1, w, size * 0.5);
  o.globalCompositeOperation = 'source-over';
  const left = align === 'right' ? x - w + bx : align === 'center' ? x - (w - 2 * bx) / 2 - bx : x - bx;
  g.drawImage(c, 0, 0, w, h, left, y - by, w, h);
  return w - 2 * bx;
}
/** numeral followed by a small unit (回, 枚, G) */
function value(g: C, s: string, unit: string, x: number, y: number, size: number, pal: Pal) {
  let ux = x;
  if (unit) {
    g.font = `700 ${size * 0.36}px ${F.gothic}, sans-serif`;
    const uw = g.measureText(unit).width;
    label(g, unit, x, y, size * 0.36, '#ffffff', 'right');
    ux = x - uw - size * 0.06;
  }
  numeral(g, s, ux, y, size, pal, 'right');
}
/** "1/241": a small "1/" then large condensed digits */
function oddsValue(g: C, s: string, x: number, y: number, size: number, pal: Pal) {
  const digits = s.replace('1/', '');
  const w = numeral(g, digits, x, y, size, pal, 'right', 'condensed');
  numeral(g, '1/', x - w - size * 0.1, y - size * 0.3, size * 0.55, pal, 'right', 'condensed');
}
const fmt = (n: number) => n.toLocaleString('en-US');
const signed = (n: number) => (n > 0 ? '+' : '') + fmt(n);

/** background: deep navy with soft light streaks (deterministic) */
function background(g: C) {
  const b = g.createLinearGradient(0, 0, LCD_W, LCD_H);
  b.addColorStop(0, '#0a1430');
  b.addColorStop(0.5, '#060b1c');
  b.addColorStop(1, '#0c1638');
  g.fillStyle = b;
  g.fillRect(0, 0, LCD_W, LCD_H);
  g.save();
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const y0 = 60 + i * 62;
    const s = g.createLinearGradient(0, y0 - 40, 0, y0 + 40);
    s.addColorStop(0, 'rgba(60,100,200,0)');
    s.addColorStop(0.5, `rgba(70,110,210,${0.05 + (i % 3) * 0.02})`);
    s.addColorStop(1, 'rgba(60,100,200,0)');
    g.fillStyle = s;
    g.beginPath();
    g.moveTo(0, y0 - 30);
    g.bezierCurveTo(260, y0 - 80 + (i % 2) * 60, 520, y0 + 50, 800, y0 - 20);
    g.lineTo(800, y0 + 20);
    g.bezierCurveTo(520, y0 + 90, 260, y0 - 30 + (i % 2) * 60, 0, y0 + 10);
    g.closePath();
    g.fill();
  }
  g.restore();
}

// ---------- shared parts
function titleBar(g: C, m: LcdModel, title: string) {
  block(g, 6, 6, 314, 52);
  const [badge, light, dark] = BADGE[m.type];
  rr(g, 16, 14, 86, 20, 4);
  const bg = g.createLinearGradient(0, 14, 0, 34);
  bg.addColorStop(0, light);
  bg.addColorStop(1, dark);
  g.fillStyle = bg;
  g.fill();
  label(g, badge, 59, 30, 14, '#ffffff', 'center');
  g.font = `700 14px ${F.gothic}, sans-serif`;
  const rw = g.measureText(m.rate).width + 16;
  rr(g, 108, 14, rw, 20, 4);
  g.fillStyle = '#000';
  g.fill();
  g.strokeStyle = '#aab3c2';
  g.lineWidth = 1.5;
  g.stroke();
  label(g, m.rate, 108 + rw / 2, 30, 14, '#ffffff', 'center');
  label(g, m.name, 16, 52, 16, '#ffffff', 'left', 400);
  block(g, 326, 6, 468, 52);
  if (title) label(g, title, 560, 43, 28, '#ffffff', 'center');
  else ticker(g, m);
}
/** the hall message scrolling through the title block (redrawn every frame) */
function ticker(g: C, m: LcdModel) {
  if (!m.message) return;
  g.save();
  rr(g, 332, 10, 456, 44, 4);
  g.clip();
  g.font = `700 30px ${F.gothic}, sans-serif`;
  const tw = g.measureText(m.message).width;
  const x = 788 - ((m.now / 1000) * 110) % (tw + 470);
  label(g, m.message, x, 44, 30, '#ffffff', 'left');
  g.restore();
}
function dayTag(g: C, k: number, x: number, y: number) {
  const s = dayName(k);
  g.font = `700 13px ${F.gothic}, sans-serif`;
  const w = g.measureText(s).width + 12;
  g.fillStyle = DAY_COLOR[k] ?? DAY_COLOR[6];
  g.fillRect(x - w, y, w, 18);
  g.strokeStyle = '#fff';
  g.lineWidth = 1;
  g.strokeRect(x - w + 0.5, y + 0.5, w - 1, 17);
  label(g, s, x - w / 2, y + 14, 13, '#ffffff', 'center');
}
/** step that gives round gridlines */
const niceTop = (v: number) => Math.max(1000, Math.ceil(v / 1000) * 1000);

function slumpGraph(g: C, x: number, y: number, w: number, h: number, days: { d: Day; k: number }[], opts: { tags?: boolean; scale?: number } = {}) {
  const valid = days.filter((e) => e.d.slump.length > 1);
  const hi = niceTop(Math.max(0, ...valid.map((e) => e.d.max)));
  const lo = -niceTop(Math.max(0, ...valid.map((e) => -e.d.min)));
  const span = opts.scale ?? Math.max(1000, ...valid.map((e) => e.d.games));
  const py = (v: number) => y + 22 + ((hi - v) / (hi - lo)) * (h - 44);
  g.strokeStyle = 'rgba(180,195,225,0.45)';
  g.lineWidth = 1;
  for (const v of [hi, 0, lo]) {
    g.beginPath();
    g.moveTo(x + 8, Math.round(py(v)) + 0.5);
    g.lineTo(x + w - 8, Math.round(py(v)) + 0.5);
    g.stroke();
  }
  label(g, fmt(hi), x + 10, py(hi) - 4, 12, '#ffffff', 'left', 400);
  label(g, fmt(lo), x + 10, py(lo) + 14, 12, '#ffffff', 'left', 400);
  const lineColor = ['#ff3a3a', '#ffd62e', '#46d860', '#4aa8ff', '#c08cff', '#b8c2d6', '#b8c2d6'];
  for (const e of [...valid].reverse()) {
    g.strokeStyle = lineColor[e.k] ?? '#9aa6bf';
    g.lineWidth = e.k === 0 ? 2.6 : 1.6;
    g.lineJoin = 'round';
    g.beginPath();
    slumpLine(e.d).forEach(([n, v], i) => {
      const px = x + 8 + (n / span) * (w - 16);
      if (i === 0) g.moveTo(px, py(v));
      else g.lineTo(px, py(v));
    });
    g.stroke();
  }
  if (opts.tags) days.forEach((e, i) => dayTag(g, e.k, x + w - 8 - i * 58, y + h - 24));
}

/** column G values for the history graph: [current start, 1回前, 2回前 …] */
function historyCols(d: Day, n: number): { g: number; hit: Hit | null }[] {
  const out: { g: number; hit: Hit | null }[] = [{ g: d.start, hit: null }];
  for (let i = d.hits.length - 1; i >= 0 && out.length < n; i--) out.push({ g: d.hits[i].start, hit: d.hits[i] });
  while (out.length < n) out.push({ g: -1, hit: null });
  return out;
}
/** stacked-block history graph: 1 block = 50 games, colour rises with height */
function historyGraph(g: C, x: number, y: number, w: number, h: number, d: Day, type: CounterType) {
  const n = 11;
  const cols = historyCols(d, n);
  const left = x + 46;
  const cw = (w - 56) / n;
  const base = y + h - 66;
  const top = y + 26;
  const per = (base - top) / 20; // 1,000 G at the top line
  for (const [v, s] of [[500, '500'], [1000, '1,000']] as const) {
    const ly = Math.round(base - (v / 50) * per) + 0.5;
    g.strokeStyle = 'rgba(200,210,235,0.5)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(left - 4, ly);
    g.lineTo(x + w - 8, ly);
    g.stroke();
    label(g, s, left - 8, ly + 4, 12, '#ffffff', 'right', 400);
  }
  g.strokeStyle = 'rgba(230,235,245,0.7)';
  g.beginPath();
  g.moveTo(left + cw - 0.5, top - 6);
  g.lineTo(left + cw - 0.5, base + 18);
  g.stroke();
  cols.forEach((c, i) => {
    const cx = left + i * cw;
    if (c.g >= 0) {
      const blocks = Math.min(20, Math.max(1, Math.ceil(c.g / 50)));
      for (let k = 0; k < blocks; k++) {
        const by = base - (k + 1) * per + per * 0.18;
        const col = k < 10 ? ['#c9ffb8', '#3fcf4a', '#177a22'] : k < 15 ? ['#fff6b8', '#ffd21c', '#a86c00'] : ['#ffc4bc', '#ff3328', '#8a000c'];
        const gr = g.createLinearGradient(0, by, 0, by + per * 0.7);
        gr.addColorStop(0, col[0]);
        gr.addColorStop(0.45, col[1]);
        gr.addColorStop(1, col[2]);
        rr(g, cx + cw * 0.09, by, cw * 0.82, per * 0.66, 2.5);
        g.fillStyle = gr;
        g.fill();
      }
      label(g, String(c.g), cx + cw / 2, base - blocks * per + per * 0.05, 14, '#ffffff', 'center');
    }
    // index row
    g.fillStyle = '#ffffff';
    g.fillRect(cx + 3, base + 4, cw - 6, 18);
    g.strokeStyle = '#000';
    g.strokeRect(cx + 3.5, base + 4.5, cw - 7, 17);
    g.font = `700 ${i ? 14 : 12}px ${F.gothic}, sans-serif`;
    g.fillStyle = '#000';
    g.textAlign = 'center';
    g.fillText(i ? String(i) : '現在', cx + cw / 2, base + 18);
    if (c.hit) {
      rr(g, cx + 4, base + 26, cw - 8, 17, 8);
      const tg = g.createLinearGradient(0, base + 26, 0, base + 43);
      tg.addColorStop(0, '#ffffff');
      tg.addColorStop(0.25, KIND_COLOR[c.hit.kind]);
      tg.addColorStop(1, KIND_COLOR[c.hit.kind]);
      g.fillStyle = tg;
      g.fill();
      label(g, shortName(c.hit.kind, type), cx + cw / 2, base + 40, type === 'art' && c.hit.kind === 'AT' ? 11 : 13, '#ffffff', 'center');
    }
  });
  label(g, 'ボーナス', x + 8, base + 40, 11, '#ffffff', 'left');
  label(g, '連荘回数', x + 8, base + 60, 11, '#ffffff', 'left');
  // chain bands: a run of hits with chain ≥ 2, drawn from its newest to its first hit
  for (let i = 1; i < n; i++) {
    const hit = cols[i].hit;
    if (!hit || hit.chain < 2 || (cols[i - 1].hit && cols[i - 1].hit!.chain === hit.chain + 1)) continue;
    const runLen = hit.chain;
    const j = Math.min(n - 1, i + runLen - 1);
    const x0 = left + i * cw + 4;
    const x1 = left + (j + 1) * cw - 4;
    const yb = base + 48;
    g.beginPath();
    g.moveTo(x0, yb + 8);
    g.lineTo(x0 + 8, yb);
    g.lineTo(x1 - 8, yb);
    g.lineTo(x1, yb + 8);
    g.lineTo(x1 - 8, yb + 16);
    g.lineTo(x0 + 8, yb + 16);
    g.closePath();
    const bg = g.createLinearGradient(0, yb, 0, yb + 16);
    bg.addColorStop(0, runLen >= 10 ? '#ff8a80' : '#7fa6ff');
    bg.addColorStop(1, runLen >= 10 ? '#c4101c' : '#1d46c8');
    g.fillStyle = bg;
    g.fill();
    label(g, `${runLen}連`, (x0 + x1) / 2, yb + 13, 12, '#ffffff', 'center');
  }
}

// ---------- pages
function mainPage(g: C, m: LcdModel) {
  const k = m.day;
  const d = (i: number) => m.days[k + i];
  titleBar(g, m, k ? `${dayName(k)}のデータ` : '');
  const rows = 5;
  const rh = (474 - 64 - (rows - 1) * 6) / rows;
  const row = (i: number) => 64 + i * (rh + 6);
  const three = (i: number, title: string, color: string, get: (x: Day) => string, pal: Pal, isOdds = false) => {
    const y = row(i);
    block(g, 6, y, 314, rh);
    label(g, title, 16, y + 24, 18, color);
    [0, 1, 2].forEach((j) => {
      const x = 16 + j * 102;
      if (j > 0) label(g, dayName(k + j), x + 92, y + 24, 14, LABEL.text, 'right');
      const day = d(j);
      if (!day) return;
      const s = get(day);
      if (isOdds) oddsValue(g, s, x + 98, y + rh - 8, 40, pal);
      else numeral(g, s, x + 96, y + rh - 10, j === 0 ? 44 : 38, pal);
    });
  };
  if (m.type === 'art') {
    three(0, 'BB回数', LABEL.BB, (x) => String(count(x, 'BB')), PAL.red);
    three(1, 'RB回数', LABEL.RB, (x) => String(count(x, 'RB')), PAL.yellow);
    three(2, 'ART回数', LABEL.AT, (x) => String(count(x, 'AT')), PAL.orange);
  } else if (m.type === 'normal') {
    three(0, 'BB回数', LABEL.BB, (x) => String(count(x, 'BB')), PAL.red);
    three(1, 'RB回数', LABEL.RB, (x) => String(count(x, 'RB')), PAL.yellow);
    const y = row(2);
    block(g, 6, y, 314, rh);
    const t = d(0);
    [['BB確率', LABEL.BB, 'BB', PAL.red], ['RB確率', LABEL.RB, 'RB', PAL.yellow], ['合成確率', LABEL.odds, '', PAL.cyan]].forEach(([s, c, kind, p], j) => {
      const x = 16 + j * 102;
      label(g, s as string, x, y + 20, 14, c as string);
      if (t) oddsValue(g, odds(t.games, kind ? count(t, kind as HitKind) : count(t, 'BB') + count(t, 'RB')), x + 98, y + rh - 8, 42, p as Pal);
    });
  } else {
    three(0, 'AT回数', LABEL.AT, (x) => String(count(x, 'AT')), PAL.orange);
    three(1, 'AT確率', LABEL.odds, (x) => odds(x.games, count(x, 'AT')), PAL.cyan, true);
    const y = row(2);
    block(g, 6, y, 314, rh);
    const t = d(0);
    const bc = t ? bestChain(t) : { chain: 0, net: 0 };
    label(g, '最高獲得', 16, y + 24, 16, LABEL.best);
    if (t) value(g, fmt(Math.max(0, bc.net)), '枚', 172, y + rh - 10, 38, PAL.gold);
    label(g, '総ATゲーム', 186, y + 24, 14, LABEL.AT);
    if (t) value(g, fmt(t.hits.reduce((n, h) => n + h.games, 0)), 'G', 308, y + rh - 10, 34, PAL.orange);
  }
  if (m.type === 'art') {
    const y = row(3);
    block(g, 6, y, 314, rh);
    const t = d(0);
    label(g, 'ボーナス確率', 16, y + 20, 14, LABEL.odds);
    label(g, 'ART確率', 172, y + 20, 14, LABEL.AT);
    if (t) {
      oddsValue(g, odds(t.games, count(t, 'BB') + count(t, 'RB')), 152, y + rh - 8, 44, PAL.cyan);
      oddsValue(g, odds(t.games, count(t, 'AT')), 308, y + rh - 8, 44, PAL.orange);
    }
  } else {
    const y = row(3);
    block(g, 6, y, 314, rh);
    label(g, '総ゲーム数', 16, y + 24, 18, LABEL.total);
    label(g, '前回からのG', 186, y + 24, 14, LABEL.total);
    const t = d(0);
    if (t) {
      value(g, fmt(t.games), 'G', 172, y + rh - 10, 40, PAL.green);
      value(g, fmt(t.start), 'G', 308, y + rh - 10, 34, PAL.green);
    }
  }
  {
    const y = row(4);
    block(g, 6, y, 314, rh);
    const t = d(0);
    if (m.type === 'art') {
      label(g, '総ゲーム数', 16, y + 24, 14, LABEL.total);
      label(g, '最大差枚数', 172, y + 24, 14, LABEL.diff);
      if (t) value(g, fmt(t.games), 'G', 160, y + rh - 10, 36, PAL.green);
      if (t) value(g, fmt(Math.max(0, t.max)), '枚', 308, y + rh - 10, 36, PAL.silver);
    } else {
      label(g, '最大差枚数', 16, y + 24, 18, LABEL.diff);
      if (t) value(g, fmt(Math.max(0, t.max)), '枚', 308, y + rh - 8, 50, PAL.silver);
    }
  }
  block(g, 326, 64, 468, 200);
  slumpGraph(g, 330, 70, 460, 192, [0, 1, 2].filter((i) => d(i)).map((i) => ({ d: d(i)!, k: k + i })), { tags: true });
  block(g, 326, 270, 468, 204);
  if (d(0)) historyGraph(g, 330, 274, 460, 196, d(0)!, m.type);
}

function historyPage(g: C, m: LcdModel) {
  const d = m.days[m.day];
  titleBar(g, m, `当たり履歴　${dayName(m.day)}`);
  if (!d) return;
  const hits = [...d.hits].reverse();
  const per = 6;
  const from = Math.min(m.scroll * per, Math.max(0, hits.length - 1));
  const cw = (788 - 6) / per;
  for (let i = 0; i < per; i++) {
    const x = 6 + i * cw;
    block(g, x, 64, cw - 6, 410);
    const h = hits[from + i];
    if (!h) continue;
    const no = d.hits.length - (from + i);
    label(g, `${no}回目`, x + (cw - 6) / 2, 100, 24, LABEL.text, 'center');
    rr(g, x + 18, 112, cw - 42, 28, 14);
    g.fillStyle = KIND_COLOR[h.kind];
    g.fill();
    label(g, hitName(h.kind, m.type), x + (cw - 6) / 2, 133, 20, '#ffffff', 'center');
    if (h.chain > 1) label(g, `${h.chain}連目${h.inArt ? '（ART中）' : ''}`, x + (cw - 6) / 2, 162, 15, '#9cc0ff', 'center');
    const t = h.time ? new Date(h.time) : null;
    const tm = t ? `${t.getHours()}:${String(t.getMinutes()).padStart(2, '0')}` : '--:--';
    numeral(g, tm, x + (cw - 6) / 2, 210, 40, PAL.white, 'center');
    label(g, 'スタート', x + 12, 254, 14, LABEL.total);
    value(g, String(h.start), 'G', x + cw - 16, 304, 42, PAL.green);
    label(g, '獲得', x + 12, 346, 14, LABEL.diff);
    value(g, fmt(Math.max(0, h.net)), '枚', x + cw - 16, 396, 38, PAL.silver);
    label(g, `${fmt(h.total)}G目`, x + (cw - 6) / 2, 452, 14, LABEL.dim, 'center', 400);
  }
  if (!hits.length) label(g, '本日の当たりはありません', 400, 270, 26, LABEL.text, 'center');
  else label(g, `${from + 1}〜${Math.min(hits.length, from + per)} / ${hits.length}件`, 788, 470, 13, LABEL.dim, 'right', 400);
}

function daysPage(g: C, m: LcdModel) {
  titleBar(g, m, '日別データ');
  const cols = 4;
  const from = Math.min(m.scroll, Math.max(0, m.days.length - cols));
  const cw = 788 / cols;
  const rowsN = {
    normal: ['BB', 'RB', '合成確率', '総ゲーム', '最大差枚', '最終G'],
    at: ['AT', 'AT確率', '最高獲得', '総ゲーム', '最大差枚', '最終G'],
    art: ['BB', 'RB', 'ART', '総ゲーム', '最大差枚', '最終G'],
  }[m.type];
  const rowColor = { normal: [LABEL.BB, LABEL.RB], at: [LABEL.AT, LABEL.odds], art: [LABEL.BB, LABEL.RB, LABEL.AT] }[m.type];
  for (let i = 0; i < cols; i++) {
    const k = from + i;
    const x = 6 + i * cw;
    const d = m.days[k];
    rr(g, x, 64, cw - 6, 30, 6);
    g.fillStyle = DAY_COLOR[k] ?? DAY_COLOR[6];
    g.fill();
    label(g, dayName(k), x + (cw - 6) / 2, 87, 20, '#ffffff', 'center');
    const rh = 44;
    rowsN.forEach((name, r) => {
      const y = 98 + r * (rh + 4);
      block(g, x, y, cw - 6, rh);
      label(g, name, x + 10, y + 18, 12, rowColor[r] ?? LABEL.dim);
      if (!d) return;
      const right = x + cw - 16;
      const by = y + rh - 5;
      if (m.type !== 'at') {
        if (r === 0) numeral(g, String(count(d, 'BB')), right, by, 32, PAL.red);
        if (r === 1) numeral(g, String(count(d, 'RB')), right, by, 32, PAL.yellow);
        if (r === 2 && m.type === 'art') numeral(g, String(count(d, 'AT')), right, by, 32, PAL.orange);
        else if (r === 2) oddsValue(g, odds(d.games, count(d, 'BB') + count(d, 'RB')), right, by, 30, PAL.cyan);
      } else {
        if (r === 0) numeral(g, String(count(d, 'AT')), right, by, 32, PAL.orange);
        if (r === 1) oddsValue(g, odds(d.games, count(d, 'AT')), right, by, 30, PAL.cyan);
        if (r === 2) value(g, d.partial ? '-' : fmt(Math.max(0, bestChain(d).net)), '枚', right, by, 28, PAL.gold);
      }
      if (r === 3) value(g, fmt(d.games), 'G', right, by, 28, PAL.green);
      if (r === 4) value(g, d.partial ? '-' : fmt(Math.max(0, d.max)), '枚', right, by, 28, PAL.silver);
      if (r === 5) value(g, d.partial ? '-' : fmt(d.start), 'G', right, by, 28, PAL.green);
    });
    const gy = 98 + 6 * (rh + 4);
    block(g, x, gy, cw - 6, 474 - gy);
    if (d && d.slump.length > 1) slumpGraph(g, x, gy - 6, cw - 6, 474 - gy + 10, [{ d, k }], { scale: Math.max(1000, d.games) });
    else if (d) label(g, 'データなし', x + (cw - 6) / 2, gy + 50, 12, LABEL.dim, 'center', 400);
  }
}

function slumpPage(g: C, m: LcdModel) {
  const t = m.days[0];
  titleBar(g, m, t ? `スランプ　本日 ${signed(t.diff)}枚` : 'スランプグラフ');
  block(g, 6, 64, 788, 250);
  if (t) slumpGraph(g, 10, 68, 780, 242, [{ d: t, k: 0 }], { tags: true });
  const w = 788 / 6;
  for (let i = 0; i < 6; i++) {
    const x = 6 + i * w;
    block(g, x, 320, w - 6, 154);
    const d = m.days[i + 1];
    if (d && d.slump.length > 1) slumpGraph(g, x, 322, w - 6, 152, [{ d, k: i + 1 }], { tags: true });
    else {
      dayTag(g, i + 1, x + w - 14, 448);
      label(g, 'データなし', x + (w - 6) / 2, 400, 12, LABEL.dim, 'center', 400);
    }
  }
}

function areaPage(g: C, m: LcdModel) {
  titleBar(g, m, 'エリアグラフ');
  block(g, 6, 64, 788, 410);
  const bins = 10;
  const today = areaBins(m.days.slice(0, 1), bins);
  const all = areaBins(m.days, bins);
  const total = all.reduce((a, b) => a + b, 0);
  const max = Math.max(1, ...all);
  const left = 70;
  const base = 400;
  const cw = (770 - left) / bins;
  label(g, `${{ normal: 'ボーナス', at: 'AT', art: '当たり' }[m.type]}までのゲーム数（保存期間 ${m.days.length}日・${total}回）`, 18, 92, 16, LABEL.text);
  rr(g, 600, 78, 14, 14, 3);
  g.fillStyle = '#3fcf4a';
  g.fill();
  label(g, '期間', 620, 91, 13, LABEL.text);
  rr(g, 670, 78, 14, 14, 3);
  g.fillStyle = '#ff3a3a';
  g.fill();
  label(g, '本日', 690, 91, 13, LABEL.text);
  for (let i = 0; i < bins; i++) {
    const x = left + i * cw;
    const h = (all[i] / max) * 260;
    const gr = g.createLinearGradient(0, base - h, 0, base);
    gr.addColorStop(0, '#c9ffb8');
    gr.addColorStop(0.5, '#3fcf4a');
    gr.addColorStop(1, '#177a22');
    rr(g, x + 8, base - h, cw * 0.5, h, 3);
    g.fillStyle = gr;
    g.fill();
    const th = (today[i] / max) * 260;
    rr(g, x + 8 + cw * 0.52, base - th, cw * 0.3, th, 3);
    g.fillStyle = '#ff3a3a';
    g.fill();
    label(g, total ? `${Math.round((all[i] / total) * 100)}%` : '', x + cw / 2, base - h - 8, 14, '#ffffff', 'center');
    label(g, i === bins - 1 ? `${i * 100 + 1}〜` : `〜${(i + 1) * 100}`, x + cw / 2, base + 22, 13, LABEL.text, 'center', 400);
  }
  g.strokeStyle = 'rgba(230,235,245,0.7)';
  g.beginPath();
  g.moveTo(left, base + 0.5);
  g.lineTo(770, base + 0.5);
  g.stroke();
}

function bestPage(g: C, m: LcdModel) {
  titleBar(g, m, '過去最高');
  const b = withToday(m.best, m.days[0]);
  const cards: [string, string, string, Pal][] = [
    [{ normal: '最高ボーナス回数', at: '最高AT回数', art: '最高当たり回数' }[m.type], fmt(b.hits), '回', PAL.gold],
    ['最大差枚数', fmt(b.max), '枚', PAL.silver],
    ['最高一撃（連荘中の獲得）', fmt(b.chainNet), '枚', PAL.gold],
  ];
  cards.forEach(([name, v, u, pal], i) => {
    const y = 64 + i * 138;
    block(g, 6, y, 788, 132);
    label(g, name, 24, y + 36, 24, LABEL.best);
    value(g, v, u, 770, y + 112, 76, pal);
  });
}

function menuPage(g: C, m: LcdModel) {
  titleBar(g, m, 'メニュー');
  const cw = 788 / 3;
  MENU.forEach((it, i) => {
    const x = 6 + (i % 3) * cw;
    const y = 70 + Math.floor(i / 3) * 196;
    block(g, x + 6, y, cw - 18, 184);
    if (i === m.menuIndex) {
      g.save();
      g.shadowColor = '#ffd23a';
      g.shadowBlur = 18;
      rr(g, x + 6, y, cw - 18, 184, 7);
      g.lineWidth = 5;
      g.strokeStyle = '#ffd23a';
      g.stroke();
      g.restore();
    }
    label(g, it.label, x + cw / 2 - 6, y + 104, 26, i === m.menuIndex ? '#ffe680' : '#ffffff', 'center');
  });
  label(g, '◀ ▶ で選択　決定で表示　戻るでメイン', 400, 470, 15, LABEL.dim, 'center', 400);
}

/** shown while the call lamp is on: how to use the counter */
function guidePage(g: C, m: LcdModel) {
  titleBar(g, m, '');
  g.save();
  rr(g, 332, 10, 456, 44, 4);
  g.fillStyle = Math.floor(m.now / 500) % 2 ? '#c4101c' : '#7a0a12';
  g.fill();
  g.restore();
  label(g, '呼出中', 560, 44, 30, '#ffffff', 'center');
  block(g, 6, 64, 788, 410);
  label(g, 'データカウンターの使い方', 24, 100, 24, LABEL.best);
  const rows: [string, string, string][] = [
    ['呼出', 'C', '店員を呼ぶ（もう一度押すと解除）'],
    ['メニュー', 'M', '画面の一覧を開く・閉じる'],
    ['◀　▶', ',　.', '日付やページを切り替える'],
    ['決定', '/', '選んだ画面を開く（メインでは当たり履歴）'],
    ['戻る', 'N', '前の画面へ。メインでは本日に戻る'],
  ];
  rows.forEach(([b, k, t], i) => {
    const y = 150 + i * 52;
    rr(g, 24, y - 28, 130, 38, 6);
    g.fillStyle = '#1a2a5a';
    g.fill();
    g.strokeStyle = '#9fb8ee';
    g.lineWidth = 1.5;
    g.stroke();
    label(g, b, 89, y - 2, 20, '#ffffff', 'center');
    label(g, k, 210, y - 2, 20, '#ffd36a', 'center');
    label(g, t, 260, y - 2, 20, '#ffffff');
  });
  label(g, 'キー操作はキーボードの文字です。このシミュレーターでは呼出ランプが点滅するだけで、遊技には影響しません。', 24, 450, 14, LABEL.dim, 'left', 400);
}

function livePage(g: C, m: LcdModel) {
  const h = m.live!;
  titleBar(g, m, '');
  block(g, 6, 64, 788, 230);
  const name = h.kind === 'BB' ? 'BIG BONUS' : h.kind === 'RB' ? 'REG BONUS' : hitName(h.kind, m.type);
  numeral(g, name, 400, 150, 72, PAL[KIND_PAL[h.kind]], 'center');
  label(g, '獲得枚数', 40, 220, 22, LABEL.diff);
  value(g, fmt(Math.max(0, h.net)), '枚', 520, 276, 76, PAL.silver);
  label(g, '消化', 560, 220, 18, LABEL.total);
  value(g, String(h.games), 'G', 770, 276, 52, PAL.green);
  block(g, 6, 300, 788, 174);
  historyGraph(g, 10, 300, 780, 174, m.days[0], m.type);
}

let cache: { canvas: Sheet; rev: number } | null = null;
/**
 * Draw the whole screen. With `rev` (bumped by the caller whenever data or page change) the static
 * screen is cached and only the ticker is redrawn; animated pages (bonus in progress, guide) always redraw.
 */
export function drawLcd(g: C, m: LcdModel, rev?: number): void {
  const page = m.live && m.page === 'main' ? 'live' : m.page;
  if (rev === undefined || page === 'live' || page === 'guide') return paint(g, m);
  if (!cache || cache.rev !== rev) {
    cache ??= { canvas: sheet(), rev };
    cache.canvas.width = LCD_W;
    cache.canvas.height = LCD_H;
    cache.rev = rev;
    paint(cache.canvas.getContext('2d') as C, { ...m, message: '' });
  }
  g.drawImage(cache.canvas, 0, 0);
  if (page === 'main' && m.day === 0) ticker(g, m);
}
function paint(g: C, m: LcdModel): void {
  g.save();
  background(g);
  const page = m.live && m.page === 'main' ? 'live' : m.page;
  if (page === 'live' && m.live) livePage(g, m);
  else if (page === 'history') historyPage(g, m);
  else if (page === 'days') daysPage(g, m);
  else if (page === 'slump') slumpPage(g, m);
  else if (page === 'area') areaPage(g, m);
  else if (page === 'best') bestPage(g, m);
  else if (page === 'menu') menuPage(g, m);
  else if (page === 'guide') guidePage(g, m);
  else mainPage(g, m);
  g.restore();
}
