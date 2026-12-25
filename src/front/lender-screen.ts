import type { HallLook } from './hall.ts';

/**
 * The touch panel of the lending unit, drawn on 54 × 95 units. What such panels share, by makers' pictures
 * (docs/research/hall.md): plates of state along the top, the price and the balance as a table, a line drawing of the
 * machine and the unit that shows what moves, pages under a menu, a line of text running along the bottom.
 * Two layouts, one for each kind of unit; faces, icons and words are our own.
 */
export const SCREEN = { w: 54, h: 95, px: 8, tickerY: 88.6, tickerH: 6.4 } as const;

export type LenderPage = 'home' | 'menu' | 'loans' | 'light' | 'guide';
export type LenderKey = 'lend' | 'back' | 'call' | 'menu' | 'loans' | 'light' | 'guide' | 'home' | 'dim' | 'mid' | 'bright';
export interface LenderView {
  page: LenderPage;
  /** yen put in and not yet lent */
  balance: number;
  /** medals lent so far */
  lent: number;
  /** medals of each loan, in order */
  loans: readonly number[];
  /** medals the player holds, on a machine that has no tray */
  held: number;
  /** medals for 1,000 yen */
  rate: number;
  /** what it is at: waiting, reading a note, letting medals go (`out` of `rate`), giving the card back */
  state: 'ready' | 'note' | 'lend' | 'card';
  /** a note has just been counted */
  paid: boolean;
  out: number;
  /** backlight: 0 to 2 */
  light: number;
  /** the key that is being touched */
  touched: LenderKey | null;
  /** steps of what moves on it; stands still while nothing does */
  beat: number;
}
export const atRest = (rate: number): LenderView => ({ page: 'home', balance: 0, lent: 0, loans: [], held: 0, rate, state: 'ready', paid: false, out: 0, light: 1, touched: null, beat: 0 });

export interface PanelKey {
  key: LenderKey;
  x: number;
  y: number;
  w: number;
  h: number;
  on: boolean;
}
/** the keys of the page that is shown, and whether they can be used now */
export function panelKeys(medals: boolean, v: LenderView): PanelKey[] {
  const free = v.state === 'ready';
  const k = (key: LenderKey, x: number, y: number, w: number, h: number, on = true): PanelKey => ({ key, x, y, w, h, on });
  const home = k('home', 27, 77.6, 25, 9.4);
  if (v.page === 'menu') return [k('loans', 2, 13, 24, 28), k('light', 28, 13, 24, 28), k('guide', 2, 43, 24, 28), k('call', 28, 43, 24, 28), home];
  if (v.page === 'light') return [k('dim', 4, 34, 14, 22), k('mid', 20, 34, 14, 22), k('bright', 36, 34, 14, 22), home];
  if (v.page !== 'home') return [home];
  if (medals)
    return [
      k('menu', 1.5, 26.2, 25, 8, free),
      k('call', 27.5, 26.2, 25, 8),
      k('lend', 1.5, 74, 34.5, 13.6, free),
      k('back', 37.2, 74, 15.3, 13.6, free && v.balance > 0),
    ];
  return [
    k('lend', 1.5, 1.6, 51, 16.4, free),
    k('back', 1.5, 19.2, 25, 10.4, free && v.balance > 0),
    k('call', 27.5, 19.2, 25, 10.4),
    k('menu', 1.5, 70.6, 25, 9.6, free),
    k('loans', 27.5, 70.6, 25, 9.6, free),
  ];
}

/** what is lent, in the words of the machine it is lent to */
const WORDS = {
  medal: { unit: '枚', lend: 'メダル貸出', held: '持メダル', adding: '持メダルに加えています' },
  ball: { unit: '玉', lend: '玉貸', held: '持玉', adding: '上皿に払い出しています' },
};
const wordsOf = (look: HallLook) => WORDS[look.balls ? 'ball' : 'medal'];
export type Pen = CanvasRenderingContext2D;
/** the panel's and the unit's own type, so that it looks alike on every device: tools/lender-fonts.py */
export const TYPE = 'LenderType, sans-serif';
export async function lenderType() {
  if (typeof FontFace === 'undefined') return;
  await Promise.allSettled([400, 700].map(async (weight) => {
    const face = new FontFace('LenderType', `url(./fonts/lend-${weight}.woff2)`, { weight: String(weight) });
    document.fonts.add(await face.load());
  }));
}
interface Set {
  weight?: 400 | 700;
  align?: CanvasTextAlign;
  /** extra room between letters, in heights of the type */
  track?: number;
  /** the widest it may be */
  room?: number;
}
/** a line of type */
export function say(g: Pen, t: string, x: number, y: number, size: number, fill: string, { weight = 400, align = 'center', track = 0, room }: Set = {}) {
  g.save();
  g.font = `${weight} ${size}px ${TYPE}`;
  g.textBaseline = 'middle';
  g.textAlign = 'left';
  g.fillStyle = fill;
  const letters = track ? [...t] : [t];
  const wide = letters.map((c) => g.measureText(c).width);
  const all = wide.reduce((a, w) => a + w, 0) + track * size * (letters.length - 1);
  const k = room ? Math.min(1, room / all) : 1;
  g.translate(x - (align === 'center' ? all / 2 : align === 'right' ? all : 0) * k, y);
  g.scale(k, 1);
  let at = 0;
  letters.forEach((c, i) => (g.fillText(c, at, 0), (at += wide[i] + track * size)));
  g.restore();
}
export const word = (g: Pen, t: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = 'center', turn = 0, room?: number) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.font = `700 ${size}px ${TYPE}`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  g.fillText(t, 0, 0, room);
  g.restore();
};
export const slab = (g: Pen, x: number, y: number, w: number, h: number, r: number, top: string, bottom = top, edge?: string) => {
  const p = g.createLinearGradient(0, y, 0, y + h);
  p.addColorStop(0, top);
  p.addColorStop(1, bottom);
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = p;
  g.fill();
  if (edge) ((g.strokeStyle = edge), (g.lineWidth = 0.5), g.stroke());
};
const lines = (g: Pen, color: string, width: number, ...paths: number[][]) => {
  g.strokeStyle = color;
  g.lineWidth = width;
  g.lineJoin = g.lineCap = 'round';
  for (const p of paths) {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
    g.stroke();
  }
};
const dot = (g: Pen, x: number, y: number, r: number, fill: string) => {
  g.fillStyle = fill;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
};
/** a number with its unit, standing on one line. `tall`: the narrow, heavy figures of the medalless unit */
const amount = (g: Pen, n: number, unit: string, right: number, base: number, size: number, color: string, tall = false) => {
  g.save();
  g.textBaseline = 'alphabetic';
  g.textAlign = 'right';
  g.fillStyle = color;
  g.font = `400 ${size * (tall ? 0.6 : 0.66)}px ${TYPE}`;
  g.fillText(unit, right, base);
  const w = g.measureText(unit).width;
  g.translate(right - w - size * 0.1, base);
  if (tall) g.scale(1.16, 1);
  g.font = tall ? `700 ${size * 1.16}px Gauge, ${TYPE}` : `400 ${size}px ${TYPE}`;
  g.fillText(n.toLocaleString('en-US'), 0, 0);
  g.restore();
};

type Colour = 'green' | 'blue' | 'red' | 'amber' | 'teal' | 'brown' | 'gold';
/** the medal unit's keys: flat and square, lit a little from above, a shadow to the lower right, a small mark at the right edge */
const FLAT: Record<Colour, [top: string, bottom: string]> = {
  green: ['#2aa654', '#1c8a42'],
  blue: ['#55619a', '#454f82'],
  red: ['#c23a50', '#a62c41'],
  amber: ['#c98a1e', '#ab7212'],
  teal: ['#2f8d7c', '#247365'],
  brown: ['#8a6b3c', '#70552c'],
  gold: ['#c98a1e', '#ab7212'],
};
/** the medalless unit's: a pale rim, dark glass above and light rising from below a hard line */
const GLASS: Record<Colour, [top: string, mid: string, low: string, bottom: string]> = {
  green: ['#3f9a63', '#156336', '#1b8a49', '#46d583'],
  blue: ['#7f86ad', '#333a6e', '#444c92', '#7f8ae0'],
  red: ['#b45563', '#7c1624', '#a81c34', '#ee3a5c'],
  amber: ['#c0a35a', '#8a6d1c', '#c39a16', '#ffdc3c'],
  gold: ['#c0a35a', '#8a6d1c', '#c39a16', '#ffdc3c'],
  teal: ['#6d87a3', '#41607f', '#314c68', '#314c68'],
  brown: ['#8f7391', '#6b4d70', '#553a5a', '#553a5a'],
};
function key(g: Pen, k: PanelKey, down: boolean, colour: Colour, glass: boolean, draw: (ink: string, cx: number, cy: number) => void) {
  const { x, y, w, h, on } = k;
  g.save();
  if (glass) {
    const low = colour === 'teal' || colour === 'brown';
    const r = low ? 0.5 : 1.1;
    const [a, b, c, d] = on ? GLASS[colour] : ['#6a6c70', '#47494d', '#3a3c40', '#4b4d52'];
    slab(g, x + 0.2, y + 0.5, w, h, r, '#000000c0');
    if (down) g.translate(0, 0.4);
    slab(g, x, y, w, h, r, on ? (low ? shade(a, 1.15) : '#f3f1ec') : '#85878c', on ? (low ? shade(b, 1.15) : '#cfccc4') : '#66686d');
    const e = low ? 0.35 : 0.75;
    const p = g.createLinearGradient(0, y + e, 0, y + h - e);
    p.addColorStop(0, down ? d : a);
    p.addColorStop(0.5, down ? c : b);
    p.addColorStop(0.505, down ? b : c);
    p.addColorStop(1, down ? a : d);
    g.beginPath();
    g.roundRect(x + e, y + e, w - 2 * e, h - 2 * e, Math.max(0.2, r - e * 0.6));
    g.fillStyle = p;
    g.fill();
    // the type stands off the glass
    g.shadowColor = '#000000b0';
    g.shadowOffsetX = g.shadowOffsetY = 0.28 * SCREEN.px;
    g.shadowBlur = 0.2 * SCREEN.px;
    draw(on ? '#ffffff' : '#a9abb0', x + w / 2, y + h / 2);
  } else {
    const [a, b] = on ? FLAT[colour] : ['#39403e', '#2b312f'];
    slab(g, x + 0.5, y + 0.6, w, h, 0.5, '#1a1e1d');
    if (down) g.translate(0.35, 0.4);
    slab(g, x, y, w, h, 0.5, down ? shade(a, 1.3) : a, down ? shade(b, 1.3) : b);
    g.globalAlpha = on ? 0.45 : 0.14;
    lines(g, '#ffffff', 0.22, [x + 0.25, y + h - 0.4, x + 0.25, y + 0.2, x + w - 0.4, y + 0.2]);
    g.globalAlpha = on ? 0.75 : 0.3;
    g.fillStyle = on ? shade(b, 0.42) : '#6a7472';
    g.beginPath();
    g.moveTo(x + w - 1.7, y + h / 2 - 0.8), g.lineTo(x + w - 0.7, y + h / 2), g.lineTo(x + w - 1.7, y + h / 2 + 0.8);
    g.fill();
    g.globalAlpha = 1;
    draw(on ? '#ffffff' : '#77827f', x + w / 2 - 0.5, y + h / 2);
  }
  g.restore();
}

// --- icons, each about 10 units wide round its middle
const ICONS: Record<'menu' | 'call' | 'loans' | 'light' | 'guide' | 'home', (g: Pen, x: number, y: number, k: number, c: string) => void> = {
  menu: (g, x, y, k, c) => lines(g, c, 1.1 * k, ...[-2.6, 0, 2.6].map((d) => [x - 3.4 * k, y + d * k, x + 3.4 * k, y + d * k])),
  call: (g, x, y, k, c) => {
    // a hand bell
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - 4 * k, y + 2.4 * k);
    g.quadraticCurveTo(x - 2.7 * k, y + 1 * k, x - 2.6 * k, y - 1.2 * k);
    g.quadraticCurveTo(x - 2.2 * k, y - 4 * k, x, y - 4 * k);
    g.quadraticCurveTo(x + 2.2 * k, y - 4 * k, x + 2.6 * k, y - 1.2 * k);
    g.quadraticCurveTo(x + 2.7 * k, y + 1 * k, x + 4 * k, y + 2.4 * k);
    g.fill();
    dot(g, x, y + 3.5 * k, 1.1 * k, c);
  },
  loans: (g, x, y, k, c) => {
    lines(g, c, 0.8 * k, [x - 3.4 * k, y - 4.4 * k, x + 3.4 * k, y - 4.4 * k, x + 3.4 * k, y + 4.4 * k, x - 3.4 * k, y + 4.4 * k, x - 3.4 * k, y - 4.4 * k]);
    lines(g, c, 0.8 * k, ...[-2, 0.2, 2.4].map((d) => [x - 1.6 * k, y + d * k, x + 1.8 * k, y + d * k]));
  },
  light: (g, x, y, k, c) => {
    dot(g, x, y, 2 * k, c);
    lines(g, c, 0.8 * k, ...Array.from({ length: 8 }, (_, i) => [3.1, 4.6].flatMap((r) => [x + r * k * Math.cos((i * Math.PI) / 4), y + r * k * Math.sin((i * Math.PI) / 4)])));
  },
  guide: (g, x, y, k, c) => {
    g.strokeStyle = c;
    g.lineWidth = 0.8 * k;
    g.beginPath();
    g.arc(x, y, 4.2 * k, 0, 7);
    g.stroke();
    dot(g, x, y - 1.9 * k, 0.75 * k, c);
    lines(g, c, 1.2 * k, [x, y - 0.1 * k, x, y + 2.2 * k]);
  },
  home: (g, x, y, k, c) => {
    g.strokeStyle = c;
    g.lineWidth = 1 * k;
    g.beginPath();
    g.moveTo(x - 1.6 * k, y - 2.4 * k);
    g.lineTo(x + 0.8 * k, y - 2.4 * k);
    g.arc(x + 0.8 * k, y + 0.2 * k, 2.6 * k, -Math.PI / 2, Math.PI / 2);
    g.lineTo(x - 2.6 * k, y + 2.8 * k);
    g.stroke();
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - 4 * k, y - 2.4 * k), g.lineTo(x - 1.2 * k, y - 4.4 * k), g.lineTo(x - 1.2 * k, y - 0.4 * k);
    g.fill();
  },
};

/** the machine and the unit beside it in outline, and what is on its way between them; 25 × 23 units */
function scheme(g: Pen, x: number, y: number, medals: boolean, v: LenderView) {
  const line = '#c3c9c7';
  g.save();
  g.translate(x, y);
  g.scale(0.92, 0.92);
  const box = (bx: number, by: number, bw: number, bh: number, c = line, w = 0.35) => lines(g, c, w, [bx, by, bx + bw, by, bx + bw, by + bh, bx, by + bh, bx, by]);
  box(0, 0, 17, 22);
  box(1.6, 1.4, 13.8, 3.2);
  for (let i = 0; i < 3; i++) (box(2.6 + i * 4.1, 6, 3.7, 4.8), dot(g, 5.2 + i * 3.2, 13.8, 0.75, line));
  lines(g, line, 0.35, [0, 12.2, 17, 12.2], [0, 15.4, 17, 15.4]);
  lines(g, line, 0.5, [1.2, 13.8, 2.4, 13.8]);
  if (medals) lines(g, line, 0.35, [1.6, 19, 2.4, 20.8, 14.6, 20.8, 15.4, 19, 1.6, 19]);
  const ux = 18.4;
  box(ux, 0, medals ? 5 : 3.6, 22);
  const uw = medals ? 5 : 3.6;
  box(ux + 0.8, medals ? 4.4 : 6.6, uw - 1.6, 4.6);
  const step = v.beat % 4;
  const hot = v.beat % 2 === 0;
  const green = '#4bea8f';
  const arrow = (ax: number, ay: number, turn: number, c: string, s = 1) => {
    g.save();
    g.translate(ax, ay);
    g.rotate(turn);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(2.4 * s, 0), g.lineTo(0, -1.8 * s), g.lineTo(0, -0.7 * s), g.lineTo(-2 * s, -0.7 * s), g.lineTo(-2 * s, 0.7 * s), g.lineTo(0, 0.7 * s), g.lineTo(0, 1.8 * s);
    g.fill();
    g.restore();
  };
  // where a note goes in, and the card
  const note = v.state === 'note';
  const card = v.state === 'card';
  lines(g, note || (v.state === 'ready' && !v.balance) ? green : line, 0.6, medals ? [ux + 0.9, 2.2, ux + uw - 0.9, 2.2] : [ux + 1.8, 1.4, ux + 1.8, 5]);
  lines(g, card ? '#5fb4ff' : line, 0.6, [ux + uw - 1.1, 11, ux + uw - 1.1, 14]);
  if (note) {
    const d = 0.6 - step * 1.1;
    slab(g, ux + 0.7, -1.2 - d, uw - 1.4, 3.2, 0.3, hot ? green : '#2aa463');
    arrow(ux + uw + 2.6, 0.4, Math.PI / 2, hot ? green : '#2aa463', 0.9);
  }
  if (card) {
    slab(g, ux + uw - 0.6 + Math.min(step, 2) * 0.7, 11, 3.6, 3, 0.4, hot ? '#5fb4ff' : '#2b6fae');
    arrow(ux + uw + 3.2, 16.4, 0, hot ? '#5fb4ff' : '#2b6fae', 0.9);
  }
  if (medals) lines(g, v.state === 'lend' ? green : line, 0.45, [ux + 0.8, 15.6, ux - 1.2, 18, ux - 3, 19]);
  if (v.state === 'lend') {
    if (medals) {
      g.strokeStyle = hot ? '#17b23c' : '#0f7427';
      g.lineWidth = 1.1;
      g.beginPath();
      g.arc(ux + 1.4, 15.6, 2.1, 0, 7);
      g.stroke();
      arrow(ux - 5.6, 16.4, 2.6, hot ? '#17b23c' : '#0f7427', 0.8);
    }
    if (medals) for (let i = 0; i < 5; i++) {
      const u = ((i + step / 4) / 5) % 1;
      dot(g, ux + 0.6 - 5.2 * u, 15.2 + 4.4 * u ** 0.8, 0.55, '#ffffff');
    }
    else for (let i = 0; i < 4; i++) arrow(15.6 - ((i * 3.2 + step * 0.8) % 12.8), 17.6, Math.PI, i % 2 ? green : '#2aa463', 0.75);
  }
  g.restore();
}

/** a band that says what to do now, in outlined type; its chevrons run while something is on its way */
function banner(g: Pen, y: number, h: number, v: LenderView, adding: string) {
  const busy = v.state !== 'ready';
  slab(g, 0, y, SCREEN.w, h, 0, busy ? '#3c1014' : '#10141c', busy ? '#1d0709' : '#05070b');
  const step = busy ? v.beat % 3 : 0;
  for (let i = 0; i < 3; i++) {
    const x = 1 + i * 3;
    g.globalAlpha = [1, 0.6, 0.3][(i + step) % 3];
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.moveTo(x, y + h / 2), g.lineTo(x + 2.2, y + 0.7), g.lineTo(x + 4.4, y + 0.7), g.lineTo(x + 2.2, y + h / 2), g.lineTo(x + 4.4, y + h - 0.7), g.lineTo(x + 2.2, y + h - 0.7);
    g.fill();
  }
  g.globalAlpha = 1;
  const t =
    v.state === 'note' ? '紙幣を確認しています'
    : v.state === 'card' ? 'カードをお取りください'
    : v.state === 'lend' ? adding
    : v.paid ? '1,000円 入金しました'
    : v.balance ? '貸出を押してください'
    : '紙幣を入れてください';
  g.save();
  g.font = `700 4.1px ${TYPE}`;
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  g.lineJoin = 'round';
  g.strokeStyle = '#000000';
  g.lineWidth = 1.3;
  const room = 41;
  g.strokeText(t, 32.4, y + h / 2 + 0.2, room);
  g.fillStyle = busy ? '#ffb02e' : '#f4e62a';
  g.fillText(t, 32.4, y + h / 2 + 0.2, room);
  g.restore();
}
const STATE = { ready: ['受付中', '#17a53c'], note: ['確認中', '#c47a00'], lend: ['払出中', '#17a53c'], card: ['返却中', '#2f6fc4'] } as const;

/** a black field, and at its left a name on a plate lit across one corner, or only a stroke that sets the name off */
function row(g: Pen, y: number, h: number, name: string, plate: boolean, value: () => void) {
  g.fillStyle = '#000000';
  g.fillRect(1, y, 52, h);
  if (plate) {
    const p = g.createLinearGradient(1.4, y, 20, y + h * 1.4);
    p.addColorStop(0, '#3f7f8f');
    p.addColorStop(0.42, '#2b6172');
    p.addColorStop(0.5, '#255463');
    p.addColorStop(1, '#204a58');
    g.fillStyle = p;
    g.fillRect(1.5, y + 0.5, 18.6, h - 1);
  } else {
    g.fillStyle = '#3f7f8f';
    g.fillRect(14.6, y + 0.6, 0.5, h - 1.2);
  }
  say(g, name, plate ? 10.8 : 7.9, y + h / 2 + 0.15, plate ? Math.min(4.2, h * 0.52) : Math.min(3.6, h * 0.66), '#e6e9ee', { track: name.length === 2 ? 0.7 : 0, room: plate ? 16.5 : 12.4 });
  value();
}
/** a colour `k` times as bright */
const shade = (hex: string, k = 0.66) => '#' + [1, 3, 5].map((i) => Math.min(255, Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).toString(16).padStart(2, '0')).join('');
const GROUND = '#66626b';

function chips(g: Pen, v: LenderView, y: number, h: number) {
  const open = v.state === 'ready';
  const carded = v.balance > 0 || v.state === 'lend' || v.state === 'card';
  const list: [string, string, string, number][] = [
    ['一般', '#f0eee8', '#2a2a2e', 0.9],
    open && v.balance < 10000 ? ['入金可', '#17b23c', '#07340f', 0.05] : ['入金不可', '#e01f3a', '#ffffff', 0],
    carded ? ['カード有', '#2f7fd6', '#ffffff', 0] : ['カード無', '#000000', '#e6e9ee', 0],
  ];
  list.forEach(([t, fill, ink, track], i) => {
    g.fillStyle = fill;
    g.fillRect(1 + i * 17.5, y, 17, h);
    say(g, t, 9.5 + i * 17.5, y + h / 2 + 0.15, h * 0.66, ink, { weight: 700, track, room: 15 });
  });
}
type Put = (k: LenderKey, colour: Colour, draw: (ink: string, cx: number, cy: number) => void) => void;
/** an icon and a word beside it */
const beside = (g: Pen, icon: keyof typeof ICONS, t: string, size: number, k: number, track = 0) => (ink: string, cx: number, cy: number) => {
  g.font = `400 ${size}px ${TYPE}`;
  const wide = Math.min(g.measureText(t).width + track * size * (t.length - 1), 15.5);
  const all = 7.6 * k + 1.8 + wide;
  ICONS[icon](g, cx - all / 2 + 3.8 * k, cy, k, ink);
  say(g, t, cx + all / 2 - wide, cy + 0.15, size, ink, { align: 'left', track, room: 15.5 });
};

function home(g: Pen, look: HallLook, v: LenderView, put: Put) {
  if (look.medals) {
    g.fillStyle = GROUND;
    g.fillRect(0, 0, 54, 95);
    chips(g, v, 0.8, 5);
    row(g, 6.6, 7, '20スロ', true, () => {
      g.font = `400 4px ${TYPE}`;
      const yen = g.measureText('1,000').width + 3.1;
      amount(g, 1000, '円', 52, 11.6, 4, '#e6e9ee');
      say(g, '/', 52 - yen - 1.2, 10.3, 3.8, '#e6e9ee');
      amount(g, v.rate, '枚', 52 - yen - 2.6, 11.6, 4, '#e6e9ee');
    });
    row(g, 14.4, 10, '残高', true, () => amount(g, v.balance, '円', 52, 22, 6.4, '#ffffff'));
    put('menu', 'blue', beside(g, 'menu', 'メニュー', 3.5, 0.66));
    put('call', 'teal', beside(g, 'call', '呼出', 3.8, 0.7, 0.7));
    g.fillStyle = '#000000';
    g.fillRect(1, 35.4, 52, 25.6);
    scheme(g, 3.4, 39.6, true, v);
    const [state, tone] = STATE[v.state];
    g.fillStyle = v.beat % 4 < 2 || v.state === 'ready' ? tone : shade(tone, 0.6);
    g.fillRect(33, 38, 18, 5.8);
    say(g, state, 42, 41.05, 3.9, '#ffffff', { weight: 700 });
    if (v.state === 'lend') {
      lines(g, '#aab2b0', 0.3, [33, 46, 51, 46, 51, 51.4, 33, 51.4, 33, 46]);
      say(g, '残', 34.2, 48.9, 3.4, '#e6e9ee', { align: 'left' });
      amount(g, v.rate - v.out, '枚', 50.4, 50.4, 4.4, '#ffffff');
      g.fillStyle = '#2a302e';
      g.fillRect(33, 54, 18, 1.6);
      g.fillStyle = '#17b23c';
      g.fillRect(33, 54, (18 * v.out) / v.rate, 1.6);
    } else {
      const text = v.state === 'note' ? ['紙幣を', '確認しています'] : v.state === 'card' ? ['カードを', 'お取りください'] : v.paid ? ['1,000円', '入金しました'] : v.balance ? ['貸出を', '押してください'] : ['紙幣を', '入れてください'];
      text.forEach((t, i) => say(g, t, 42, 49.4 + i * 4.7, 3.3, v.paid ? '#ffe04a' : '#e6e9ee', { room: 18.4 }));
    }
    row(g, 61.8, 5.4, '貸出計', false, () => amount(g, v.lent, '枚', 52, 66.1, 4.2, '#ffffff'));
    row(g, 68, 5.4, '回数', false, () => amount(g, v.loans.length, '回', 52, 72.3, 4.2, '#ffffff'));
    put('lend', 'green', (ink, cx, cy) => {
      say(g, '貸出', cx, cy - 2.1, 6, ink, { weight: 700, track: 0.7 });
      say(g, `1,000円 / ${v.rate}枚`, cx, cy + 3.9, 3.1, ink);
    });
    put('back', 'red', (ink, cx, cy) => say(g, '返却', cx, cy + 0.15, 4.4, ink, { track: 0.35, room: 12 }));
    return;
  }
  const words = wordsOf(look);
  woven(g);
  put('lend', 'gold', (ink, cx, cy) => say(g, words.lend, cx, cy + 0.3, 7, ink, { weight: 700, track: words.lend.length > 2 ? 0.04 : 0.5, room: 44 }));
  put('back', 'red', (ink, cx, cy) => say(g, '返却', cx, cy + 0.3, 5.6, ink, { weight: 700, track: 0.3 }));
  put('call', 'blue', (ink, cx, cy) => say(g, '呼出', cx, cy + 0.3, 5.6, ink, { weight: 700, track: 0.3 }));
  g.save();
  g.globalAlpha = 0.82;
  slab(g, 2.6, 31, 48.8, 30.2, 0.9, '#4a5f78', '#2b3b50', '#7990aa');
  g.restore();
  if (v.state === 'ready') {
    const pale = '#eef3f8';
    for (const y of [44.8, 53]) lines(g, '#a9bacb', 0.2, [3.8, y, 50.2, y]);
    say(g, '残高', 5.4, 39, 3.9, pale, { align: 'left' });
    say(g, `${v.rate}${words.unit}/1,000円`, 48.8, 34.6, 2.9, pale, { align: 'right' });
    amount(g, v.balance, '円', 48.8, 43, 6.2, '#ffffff', true);
    say(g, words.held, 5.4, 49.2, 3.6, pale, { align: 'left' });
    amount(g, v.held, words.unit, 48.8, 51.6, 5.4, '#ffffff', true);
    say(g, '貸出計', 5.4, 57.4, 3.6, pale, { align: 'left' });
    amount(g, v.lent, words.unit, 48.8, 59.8, 5.4, '#ffffff', true);
  } else {
    slab(g, 3.6, 32, 46.8, 28.2, 0.5, '#07080a');
    scheme(g, 5.6, 37, false, v);
    const [state, tone] = STATE[v.state];
    slab(g, 33, 35.4, 16, 5.8, 0.4, v.beat % 4 < 2 ? tone : shade(tone, 0.6));
    say(g, v.state === 'lend' ? '加算中' : state, 41, 38.5, 3.8, '#ffffff', { weight: 700 });
    if (v.state === 'lend') {
      amount(g, v.out, words.unit, 48.8, 50.4, 6.4, '#ffffff', true);
      slab(g, 33, 53, 16, 1.6, 0.3, '#2d2c28');
      slab(g, 33, 53, Math.max(0.1, (16 * v.out) / v.rate), 1.6, 0.3, '#ffdc3c');
    }
  }
  banner(g, 62.4, 6.4, v, words.adding);
  put('menu', 'teal', (ink, cx, cy) => say(g, 'メニュー', cx, cy + 0.3, 4.4, ink, { room: 21 }));
  put('loans', 'brown', (ink, cx, cy) => say(g, '明細', cx, cy + 0.3, 4.8, ink, { track: 0.4 }));
  chips(g, v, 81.8, 4.8);
}
/** the ground of the medalless unit's panel: dark blue, finely ruled aslant, lit from the middle */
function woven(g: Pen) {
  const p = g.createRadialGradient(27, 42, 4, 27, 42, 60);
  p.addColorStop(0, '#27405a');
  p.addColorStop(1, '#070c14');
  g.fillStyle = p;
  g.fillRect(0, 0, 54, 95);
  g.save();
  g.beginPath();
  g.rect(0, 0, 54, 95);
  g.clip();
  g.globalAlpha = 0.3;
  for (let x = -95; x < 54; x += 1.4) lines(g, '#000000', 0.55, [x, 95, x + 95, 0]);
  g.restore();
}

function page(g: Pen, look: HallLook, v: LenderView, put: Put) {
  const { medals } = look;
  const { unit } = wordsOf(look);
  if (medals) (g.fillStyle = GROUND), g.fillRect(0, 0, 54, 95);
  else woven(g);
  const bar = g.createLinearGradient(0, 0, 0, 10.6);
  bar.addColorStop(0, medals ? '#3a3f4e' : '#2e4a66');
  bar.addColorStop(1, medals ? '#2f3340' : '#1a2c40');
  g.fillStyle = bar;
  g.fillRect(0, 0, 54, 10.6);
  g.fillStyle = medals ? '#5fb3c4' : '#ffdc3c';
  g.fillRect(2.6, 1.9, 0.7, 6.8);
  say(g, { menu: 'メニュー', loans: 'ご利用明細', light: '画面の明るさ', guide: 'ご利用案内', home: '' }[v.page], 4.9, 5.4, 4.4, '#ffffff', { align: 'left' });
  if (v.page === 'menu') {
    for (const [k, t] of [['loans', 'ご利用明細'], ['light', '明るさ'], ['guide', 'ご利用案内'], ['call', '係員呼出']] as const)
      put(k, k === 'call' ? 'teal' : 'blue', (ink, cx, cy) => (ICONS[k](g, cx, cy - 4, 1.25, ink), say(g, t, cx, cy + 8.4, 3.5, ink, { room: 20 })));
  } else if (v.page === 'loans') {
    g.fillStyle = '#000000';
    g.fillRect(1, 12, 52, 49);
    g.fillStyle = '#2b6172';
    g.fillRect(1.5, 12.5, 51, 5.8);
    for (const [t, x] of [['回', 6.4], ['入金', 24.4], ['貸出', 43.6]] as const) say(g, t, x, 15.55, 3.4, '#e6e9ee');
    const from = Math.max(0, v.loans.length - 6);
    v.loans.slice(from).forEach((n, i) => {
      const base = 23.4 + i * 6.7;
      lines(g, '#3a4240', 0.2, [1.5, base + 2, 52.5, base + 2]);
      say(g, String(from + i + 1), 8.4, base - 1.4, 3.8, '#c4cac8', { align: 'right' });
      amount(g, 1000, '円', 32, base, 3.9, '#e6e9ee');
      amount(g, n, unit, 51.6, base, 3.9, '#ffffff');
    });
    if (!v.loans.length) say(g, 'ご利用はありません', 27, 38, 3.8, '#9aa3a0');
    row(g, 62, 6.4, '合計', true, () => (amount(g, v.loans.length * 1000, '円', 36.6, 66.8, 3.8, '#ffffff'), amount(g, v.lent, unit, 52, 66.8, 3.8, '#ffffff')));
    row(g, 69.2, 6.4, '残高', true, () => amount(g, v.balance, '円', 52, 74.1, 4.4, '#ffffff'));
  } else if (v.page === 'light') {
    g.fillStyle = '#000000';
    g.fillRect(0, 11.6, 54, 17);
    say(g, '見やすい明るさを', 27, 17, 3.9, '#ffffff', { track: 0.05 });
    say(g, 'お選びください。', 27, 23.4, 3.9, '#ffffff', { track: 0.05 });
    for (const [i, [k, t]] of ([['dim', '暗い'], ['mid', '標準'], ['bright', '明るい']] as const).entries())
      put(k, v.light === i ? 'amber' : 'blue', (ink, cx, cy) => (ICONS.light(g, cx + (medals ? 0.4 : 0), cy - 3.6, 0.55 + 0.22 * i, ink), say(g, t, cx, cy + 6.8, 3.4, ink, { room: 11 })));
    // steps of grey, to judge it by
    for (let i = 0; i < 8; i++) (g.fillStyle = `rgb(${[0, 1, 2].map(() => Math.round(255 * (i / 7) ** 1.2)).join()})`), g.fillRect(5 + i * 5.5, 61, 5.6, 8);
  } else {
    g.fillStyle = '#000000';
    g.fillRect(1, 12, 52, 63.4);
    [
      ['紙幣を1枚ずつ入れます。', '硬貨は使えません。'],
      ['貸出を押します。', `1,000円ごとに${v.rate}${unit}です。`],
      ['終わるときは返却。', 'カードをお取りください。'],
      ['困ったときは呼出。', '係員がうかがいます。'],
    ].forEach(([a, b], i) => {
      const y = 20.4 + i * 15.4;
      g.fillStyle = '#2b6172';
      g.fillRect(2.4, y - 4.4, 6.4, 6.4);
      say(g, String(i + 1), 5.6, y - 1, 4.2, '#ffffff', { weight: 700 });
      say(g, a, 11, y - 1.4, 3.6, '#ffffff', { align: 'left', room: 41 });
      say(g, b, 11, y + 3.8, 3, '#b4bcba', { align: 'left', room: 41 });
      if (i) lines(g, '#3a4240', 0.2, [2.4, y - 7.6, 51.6, y - 7.6]);
    });
  }
  put('home', 'blue', beside(g, 'home', '戻る', 4, 0.8, 0.8));
}

/** what runs along the bottom; the unit in front of the player moves it, the others show how it begins */
export const TICKER = 'いらっしゃいませ。　本日もご来店ありがとうございます。　紙幣は1枚ずつ入れてください。　お席を離れるときは、カードと貴重品をお持ちください。　遊技は適度に楽しむものです。　';
export function drawTicker(g: Pen, x: number, y: number) {
  g.font = `400 4.4px ${TYPE}`;
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(TICKER, x, y);
  return g.measureText(TICKER).width;
}

export function drawScreen(g: Pen, look: HallLook, v: LenderView) {
  const keys = panelKeys(look.medals, v);
  const put: Put = (k, colour, draw) => key(g, keys.find((q) => q.key === k)!, v.touched === k, colour, !look.medals, draw);
  if (v.page === 'home') home(g, look, v, put);
  else page(g, look, v, put);
  slab(g, 0, SCREEN.tickerY, 54, SCREEN.tickerH, 0, '#05070c', '#000000');
}
