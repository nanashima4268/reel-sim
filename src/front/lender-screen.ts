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

export type Pen = CanvasRenderingContext2D;
export const word = (g: Pen, t: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = 'center', turn = 0, room?: number) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.font = `700 ${size}px sans-serif`;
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
/** a number with its unit, the figures standing on one line whatever they are */
const amount = (g: Pen, n: number, unit: string, right: number, base: number, size: number, color: string) => {
  g.save();
  g.textBaseline = 'alphabetic';
  g.textAlign = 'right';
  g.fillStyle = color;
  g.font = `700 ${size * 0.46}px sans-serif`;
  g.fillText(unit, right, base);
  const w = g.measureText(unit).width;
  g.font = `700 ${size}px sans-serif`;
  g.fillText(n.toLocaleString('en-US'), right - w - size * 0.09, base);
  g.restore();
};

type Face = [top: string, bottom: string, edge: string, ink: string];
const FACES: Record<'gold' | 'red' | 'teal' | 'blue' | 'brown', Face> = {
  gold: ['#ffd968', '#d28a0a', '#fff1bd', '#2a1800'],
  red: ['#d2405a', '#86142c', '#ef9aa8', '#fff1f3'],
  teal: ['#2f9a86', '#14564a', '#8bd6c6', '#effffb'],
  blue: ['#4a78cf', '#234a99', '#9dbcf3', '#f2f7ff'],
  brown: ['#8d6a35', '#523a16', '#cfae78', '#fff6e4'],
};
/** a key as such panels draw them: a glossy upper half, an edge of light, a shadow; sunk while touched, grey while of no use */
function key(g: Pen, k: PanelKey, down: boolean, face: Face, draw: (ink: string, cx: number, cy: number) => void) {
  const [top, bottom, edge, ink] = k.on ? face : (['#4a4d55', '#30323a', '#5f636d', '#8b8f99'] as Face);
  const { x, y, w, h } = k;
  slab(g, x + 0.2, y + 0.9, w, h, 1.5, '#000000a0');
  g.save();
  if (down) g.translate(0, 0.7);
  slab(g, x, y, w, h, 1.5, down ? bottom : top, down ? top : bottom, edge);
  if (!down) slab(g, x + 0.6, y + 0.5, w - 1.2, h * 0.42, 1.1, k.on ? '#ffffff52' : '#ffffff1c', '#ffffff08');
  draw(ink, x + w / 2, y + h / 2);
  if (down) slab(g, x, y, w, h, 1.5, '#ffffff38');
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
  const line = '#b9c4d6';
  g.save();
  g.translate(x, y);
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
    const d = 5.4 - step * 1.5;
    slab(g, ux + 0.7, -1.2 - d, uw - 1.4, 3.2, 0.3, hot ? green : '#2aa463');
    arrow(ux + uw + 2.6, 0.4, Math.PI / 2, hot ? green : '#2aa463', 0.9);
  }
  if (card) {
    slab(g, ux + uw - 0.6 + Math.min(step, 2) * 0.7, 11, 3.6, 3, 0.4, hot ? '#5fb4ff' : '#2b6fae');
    arrow(ux + uw + 3.2, 16.4, 0, hot ? '#5fb4ff' : '#2b6fae', 0.9);
  }
  if (medals) lines(g, v.state === 'lend' ? green : line, 0.45, [ux + 0.8, 15.6, ux - 1.2, 18, ux - 3, 19]);
  if (v.state === 'lend') {
    if (medals) for (let i = 0; i < 5; i++) {
      const u = ((i + step / 4) / 5) % 1;
      dot(g, ux + 0.6 - 5.2 * u, 15.2 + 4.4 * u ** 0.8, 0.75, green);
    }
    else for (let i = 0; i < 4; i++) arrow(15.6 - ((i * 3.2 + step * 0.8) % 12.8), 17.6, Math.PI, i % 2 ? green : '#2aa463', 0.75);
  }
  g.restore();
}

/** a band that says what to do now; its chevrons run while something is on its way */
function banner(g: Pen, y: number, h: number, v: LenderView, medals: boolean) {
  const busy = v.state !== 'ready';
  slab(g, 0, y, SCREEN.w, h, 0, busy ? '#7a1420' : v.balance ? '#15503a' : '#1d2f58', busy ? '#4a0a13' : v.balance ? '#0c3325' : '#121e3b');
  g.save();
  g.beginPath();
  g.rect(0, y, SCREEN.w, h);
  g.clip();
  g.globalAlpha = 0.28;
  const at = busy ? (v.beat % 4) * 1.5 : 0;
  for (let i = -1; i < 4; i++) lines(g, '#ffffff', 1.3, [6 + i * 6 - at, y, 3 + i * 6 - at, y + h / 2, 6 + i * 6 - at, y + h]);
  g.restore();
  const say =
    v.state === 'note' ? '紙幣を確認しています'
    : v.state === 'card' ? 'カードをお取りください'
    : v.state === 'lend' ? (medals ? 'メダルをお取りください' : '持メダルに加えています')
    : v.paid ? '1,000円 入金しました'
    : v.balance ? '貸出 を押してください'
    : '紙幣を入れてください';
  word(g, say, 28.5, y + h / 2 + 0.1, 4.1, busy ? '#ffe37a' : '#ffffff', 'center', 0, 47);
}
const STATE = { ready: ['受付中', '#1a8f4c'], note: ['確認中', '#b87400'], lend: ['払出中', '#1a9f55'], card: ['返却中', '#2468b8'] } as const;

/** a row of the table: a name on its plate, and a value */
function row(g: Pen, y: number, h: number, name: string, plate: string, value: () => void) {
  slab(g, 1.2, y, 51.6, h, 0.5, '#04060a', '#0a0d14', '#565c68');
  slab(g, 1.6, y + 0.4, 15.4, h - 0.8, 0.3, plate, shade(plate));
  word(g, name, 9.3, y + h / 2 + 0.1, Math.min(4.3, h * 0.62), '#eef1f8', 'center', 0, 14);
  value();
}
const shade = (hex: string) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.66).toString(16).padStart(2, '0')).join('');

function home(g: Pen, look: HallLook, v: LenderView, keyOf: (k: LenderKey) => PanelKey) {
  const { medals } = look;
  const put = (k: LenderKey, face: Face, draw: (ink: string, cx: number, cy: number) => void) => key(g, keyOf(k), v.touched === k, face, draw);
  const chips = (y: number, h: number) => {
    const open = v.state === 'ready';
    const carded = v.balance > 0 || v.state === 'lend' || v.state === 'card';
    const list: [string, string, string][] = [
      ['一般', '#e9c832', '#241c00'],
      open && v.balance < 10000 ? ['入金可', '#17a04e', '#f2fff7'] : ['入金不可', '#c3283a', '#fff2f3'],
      carded ? ['カード有', '#2f7fd6', '#f2f8ff'] : ['カード無', '#1a1c22', '#a3a9b6'],
    ];
    list.forEach(([t, fill, ink], i) => {
      slab(g, 1.2 + i * 17.3, y, 16.9, h, 0.4, fill, shade(fill), '#00000060');
      word(g, t, 9.65 + i * 17.3, y + h / 2 + 0.1, h * 0.7, ink, 'center', 0, 15.6);
    });
  };
  const lend = (ink: string, cx: number, cy: number) => {
    word(g, '貸 出', cx, cy - 2.3, 7.6, ink);
    word(g, `1,000円 ${v.rate}枚`, cx, cy + 4.1, 3.5, ink);
  };
  if (medals) {
    slab(g, 0, 0, 54, 95, 0, '#59606c', '#3a4049');
    chips(1, 5);
    row(g, 6.8, 6.6, '20スロ', '#4b4664', () => word(g, `${v.rate}枚 / 1,000円`, 51, 10.2, 4.2, '#eef1f8', 'right', 0, 32));
    row(g, 14, 11, '残 高', '#4b4664', () => amount(g, v.balance, '円', 51, 22.8, 9.6, '#ffd75e'));
    put('menu', FACES.blue, (ink, cx, cy) => (ICONS.menu(g, cx - 8.6, cy, 0.62, ink), word(g, 'メニュー', cx + 3, cy + 0.1, 3.9, ink)));
    put('call', FACES.teal, (ink, cx, cy) => (ICONS.call(g, cx - 7, cy, 0.72, ink), word(g, '呼 出', cx + 3, cy + 0.1, 4.2, ink)));
    slab(g, 1.2, 35.4, 51.6, 26.4, 0.5, '#04060a', '#0a0d14', '#565c68');
    scheme(g, 3, 38, true, v);
    const [state, tone] = STATE[v.state];
    slab(g, 33.4, 37.6, 17.8, 6.2, 0.6, v.beat % 4 < 2 || v.state === 'ready' ? tone : shade(tone));
    word(g, state, 42.3, 40.8, 4.3, '#ffffff');
    if (v.state === 'lend') {
      slab(g, 33.4, 45.4, 17.8, 9, 0.4, '#000000', '#000000', '#7b8492');
      word(g, '残', 35, 50, 3.6, '#c8cfdb', 'left');
      amount(g, v.rate - v.out, '枚', 50.4, 52.2, 6.4, '#ffe9a8');
      slab(g, 33.4, 56, 17.8, 2, 0.6, '#20252e');
      slab(g, 33.4, 56, Math.max(0.1, (17.8 * v.out) / v.rate), 2, 0.6, '#5ff0a0', '#23a35c');
    } else {
      const text = v.state === 'note' ? ['紙幣を', '読み取り中'] : v.state === 'card' ? ['カードが', '出ています'] : v.paid ? ['入金', '1,000円'] : v.balance ? ['貸出 が', 'できます'] : ['紙幣を', '入れてください'];
      text.forEach((t, i) => word(g, t, 42.3, 49 + i * 5.2, 3.9, v.paid ? '#ffd75e' : '#dfe5ef', 'center', 0, 17.6));
    }
    row(g, 62.6, 5, '貸出計', '#2b3340', () => amount(g, v.lent, '枚', 51, 66.6, 4.4, '#eef1f8'));
    row(g, 68, 5, '回 数', '#2b3340', () => amount(g, v.loans.length, '回', 51, 72, 4.4, '#eef1f8'));
    put('lend', FACES.gold, lend);
    put('back', FACES.red, (ink, cx, cy) => word(g, '返 却', cx, cy + 0.1, 5, ink, 'center', 0, 14));
    return;
  }
  slab(g, 0, 0, 54, 95, 0, '#2a2620', '#0d0b09');
  // a woven ground behind the keys
  g.fillStyle = '#ffffff0a';
  for (let y = 0; y < 89; y += 1.5) for (let x = (y / 1.5) % 2 ? 0.75 : 0; x < 54; x += 1.5) g.fillRect(x, y, 0.75, 0.75);
  put('lend', FACES.gold, (ink, cx, cy) => (word(g, 'メダル貸出', cx, cy - 2.6, 7.2, ink), word(g, `1,000円 ${v.rate}枚`, cx, cy + 4.6, 3.9, ink)));
  put('back', FACES.red, (ink, cx, cy) => word(g, '返 却', cx, cy + 0.1, 5.6, ink));
  put('call', FACES.teal, (ink, cx, cy) => (ICONS.call(g, cx - 7.4, cy, 0.85, ink), word(g, '呼 出', cx + 3.2, cy + 0.1, 5, ink)));
  slab(g, 1.5, 31, 51, 30, 1.2, '#4c473c', '#26231d', '#7d7564');
  if (v.state === 'ready') {
    for (const y of [43.4, 52.2]) lines(g, '#ffffff50', 0.25, [3.5, y, 50.5, y]);
    word(g, '残高', 4, 37.6, 4.6, '#fff8e8', 'left');
    amount(g, v.balance, '円', 50.6, 41, 9.6, '#ffffff');
    word(g, '持メダル', 4, 48, 4.2, '#fff8e8', 'left');
    amount(g, v.held, '枚', 50.6, 50.4, 6.8, '#ffffff');
    word(g, '貸出計', 4, 56.8, 4.2, '#fff8e8', 'left');
    amount(g, v.lent, '枚', 50.6, 59.2, 6.8, '#ffffff');
  } else {
    slab(g, 2.6, 32, 48.8, 28, 0.8, '#04060a', '#0a0d14');
    scheme(g, 5, 35.4, false, v);
    const [state, tone] = STATE[v.state];
    const name = v.state === 'lend' ? '加算中' : state;
    slab(g, 33, 35.4, 17, 6.4, 0.6, v.beat % 4 < 2 ? tone : shade(tone));
    word(g, name, 41.5, 38.7, 4.3, '#ffffff');
    if (v.state === 'lend') {
      amount(g, v.out, '枚', 49.6, 50, 7.6, '#ffe9a8');
      slab(g, 33, 53, 17, 2.2, 0.6, '#20252e');
      slab(g, 33, 53, Math.max(0.1, (17 * v.out) / v.rate), 2.2, 0.6, '#5ff0a0', '#23a35c');
    }
  }
  banner(g, 62, 7, v, false);
  put('menu', FACES.brown, (ink, cx, cy) => (ICONS.menu(g, cx - 8.6, cy, 0.66, ink), word(g, 'メニュー', cx + 3, cy + 0.1, 4, ink)));
  put('loans', FACES.brown, (ink, cx, cy) => (ICONS.loans(g, cx - 7.4, cy, 0.72, ink), word(g, '明 細', cx + 3, cy + 0.1, 4.4, ink)));
  chips(82, 5);
}

function page(g: Pen, v: LenderView, keyOf: (k: LenderKey) => PanelKey) {
  slab(g, 0, 0, 54, 95, 0, '#59606c', '#3a4049');
  slab(g, 0, 0, 54, 10.6, 0, '#46566c', '#2b3748');
  slab(g, 2, 2.4, 0.9, 6, 0, '#dfe8f4');
  word(g, { menu: 'メニュー', loans: 'ご利用明細', light: '画面の明るさ', guide: 'ご利用案内', home: '' }[v.page], 5, 5.6, 5, '#ffffff', 'left');
  const put = (k: LenderKey, face: Face, draw: (ink: string, cx: number, cy: number) => void) => key(g, keyOf(k), v.touched === k, face, draw);
  if (v.page === 'menu') {
    for (const [k, t] of [['loans', 'ご利用明細'], ['light', '明るさ'], ['guide', 'ご利用案内'], ['call', '係員呼出']] as const)
      put(k, k === 'call' ? FACES.teal : FACES.blue, (ink, cx, cy) => (ICONS[k](g, cx, cy - 4, 1.35, ink), word(g, t, cx, cy + 8.6, 4, ink, 'center', 0, 21)));
  } else if (v.page === 'loans') {
    slab(g, 1.2, 12, 51.6, 49, 0.5, '#04060a', '#0a0d14', '#565c68');
    slab(g, 1.6, 12.4, 50.8, 6, 0.3, '#4b4664', '#312d44');
    for (const [t, x] of [['回', 6.6], ['入金', 24], ['貸出', 43]] as const) word(g, t, x, 15.5, 3.7, '#eef1f8');
    const from = Math.max(0, v.loans.length - 6);
    v.loans.slice(from).forEach((n, i) => {
      const base = 24.2 + i * 6.6;
      if (i % 2) slab(g, 1.6, base - 4.9, 50.8, 6.6, 0, '#ffffff10');
      word(g, String(from + i + 1), 9.4, base - 1.5, 4, '#c8cfdb', 'right');
      amount(g, 1000, '円', 31.5, base, 4.6, '#eef1f8');
      amount(g, n, '枚', 50.6, base, 4.6, '#ffe9a8');
    });
    if (!v.loans.length) word(g, 'ご利用はありません', 27, 38, 4.2, '#a3abb9');
    row(g, 63, 6.2, '合 計', '#4b4664', () => (amount(g, v.loans.length * 1000, '円', 34.4, 67.7, 4.4, '#eef1f8'), amount(g, v.lent, '枚', 51, 67.7, 4.4, '#ffe9a8')));
    row(g, 70, 6.2, '残 高', '#4b4664', () => amount(g, v.balance, '円', 51, 74.8, 4.8, '#ffd75e'));
  } else if (v.page === 'light') {
    word(g, '見やすい明るさを', 27, 19, 4.4, '#ffffff');
    word(g, 'お選びください', 27, 25, 4.4, '#ffffff');
    for (const [i, [k, t]] of ([['dim', '暗い'], ['mid', '標準'], ['bright', '明るい']] as const).entries())
      put(k, v.light === i ? FACES.gold : FACES.blue, (ink, cx, cy) => (ICONS.light(g, cx, cy - 3.6, 0.6 + 0.24 * i, ink), word(g, t, cx, cy + 6.8, 3.8, ink, 'center', 0, 12)));
    // steps of grey, to judge it by
    for (let i = 0; i < 8; i++) slab(g, 5 + i * 5.5, 61, 5.5, 8, 0, `rgb(${[0, 1, 2].map(() => Math.round(255 * (i / 7) ** 1.2)).join()})`);
  } else {
    slab(g, 1.2, 12, 51.6, 63, 0.5, '#04060a', '#0a0d14', '#565c68');
    [
      ['1', '紙幣を1枚ずつ入れます', '硬貨は使えません'],
      ['2', '貸出 を押します', `1,000円ごとに ${v.rate}枚`],
      ['3', '終わるときは 返却', 'カードをお取りください'],
      ['4', '困ったときは 呼出', '係員がうかがいます'],
    ].forEach(([n, a, b], i) => {
      const y = 21 + i * 15;
      dot(g, 7, y, 3.4, '#4a78cf');
      word(g, n, 7, y + 0.1, 4.4, '#ffffff');
      word(g, a, 12.4, y - 1.8, 3.9, '#ffffff', 'left', 0, 39);
      word(g, b, 12.4, y + 3.6, 3.3, '#aeb8c8', 'left', 0, 39);
      if (i) lines(g, '#39414e', 0.25, [3.4, y - 7.6, 50.6, y - 7.6]);
    });
  }
  put('home', FACES.blue, (ink, cx, cy) => (ICONS.home(g, cx - 7, cy, 0.8, ink), word(g, '戻 る', cx + 3.4, cy + 0.1, 4.6, ink)));
}

/** what runs along the bottom; the unit in front of the player moves it, the others show how it begins */
export const TICKER = 'いらっしゃいませ。　本日もご来店ありがとうございます。　紙幣は1枚ずつ入れてください。　お席を離れるときは、カードと貴重品をお持ちください。　遊技は適度に楽しむものです。　';
export function drawTicker(g: Pen, x: number, y: number) {
  g.font = '700 4.4px sans-serif';
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(TICKER, x, y);
  return g.measureText(TICKER).width;
}

export function drawScreen(g: Pen, look: HallLook, v: LenderView) {
  const keys = panelKeys(look.medals, v);
  const keyOf = (k: LenderKey) => keys.find((q) => q.key === k)!;
  if (v.page === 'home') home(g, look, v, keyOf);
  else page(g, v, keyOf);
  slab(g, 0, SCREEN.tickerY, 54, SCREEN.tickerH, 0, '#05070c', '#000000');
}
