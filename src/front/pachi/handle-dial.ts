import { TURN } from '../../engine/pachi/table.ts';

/**
 * The scale that is there while a finger holds the handle, or the mouse is over it: the handle itself is too small on a
 * phone to be set to a degree. The finger slides out of the handle to a figure, or to one of two marks that lead back to
 * the strengths last used on each side, and lets go. Colours and type are the page's (src/ui/theme.css).
 */
const SVG = 'http://www.w3.org/2000/svg';
/** px: radius of the scale's middle and its width, of the marks; the direction of 0 degrees (anticlockwise from the right) */
const R = 128, BAND = 54, MARKS = 79, ZERO = 200;
const INNER = R - BAND / 2, OUTER = R + BAND / 2;
/** degrees a ms the needle comes to the finger with, about as the hand turns the handle */
const SWEEP = TURN / 260;
/** ms it stays after a key */
const KEY_STAY = 700;
/** which side of the board a strength is for; between them balls go nowhere good */
const LEFT = [38, 72] as const, RIGHT = 80;

export interface DialUse {
  angle: () => number;
  shooting: () => boolean;
  /** the handle on the screen, null while it is out of sight */
  place: () => { x: number; y: number; r: number } | null;
  turnTo: (angle: number) => void;
}
const rad = (deg: number) => (deg * Math.PI) / 180;
const at = (r: number, angle: number) => [r * Math.cos(rad(ZERO - angle)), -r * Math.sin(rad(ZERO - angle))] as const;
const f1 = (n: number) => n.toFixed(1);
const FIGURE = '700 28px Gauge, PanelUI, sans-serif';

export function handleDial(use: DialUse) {
  const make = (tag: string, attrs: Record<string, string | number>, parent: Element, text?: string) => {
    const e = document.createElementNS(SVG, tag) as SVGElement;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    parent.append(e);
    return e;
  };
  const arc = (r: number, a: number, b: number) => {
    const [p, q] = [at(r, a), at(r, b)];
    return `M${f1(p[0])} ${f1(p[1])}A${r} ${r} 0 0 1 ${f1(q[0])} ${f1(q[1])}`;
  };
  const root = document.createElementNS(SVG, 'svg');
  root.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:visible;visibility:hidden;pointer-events:none;touch-action:none;outline:none';
  for (const [k, v] of Object.entries({ role: 'slider', 'aria-label': 'ハンドルの強さ', 'aria-valuemin': '0', 'aria-valuemax': String(TURN) })) root.setAttribute(k, v);
  document.body.append(root);

  const wheel = make('g', {}, root);
  const band = make('path', { d: arc(R, -6, TURN + 6), fill: 'none', 'stroke-width': BAND, style: 'stroke:#1c2024f0;filter:drop-shadow(0 4px 10px #0007);cursor:grab' }, wheel);
  make('path', { d: arc(R - 21, 0, TURN), fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round', style: 'stroke:var(--input)' }, wheel);
  const filled = make('path', { fill: 'none', 'stroke-width': 4, 'stroke-linecap': 'round' }, wheel);
  let ticks = ['', '', ''];
  for (let d = 0; d <= TURN; d++) {
    const kind = d % 10 === 0 ? 2 : d % 5 === 0 ? 1 : 0;
    const [a, b] = [at(R - 14, d), at(R - [9, 6, 2][kind], d)];
    ticks[kind] += `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`;
    if (d % 20 === 0) make('text', { x: f1(at(R + 13, d)[0]), y: f1(at(R + 13, d)[1] + 5), 'text-anchor': 'middle', style: 'fill:var(--muted-foreground);font:700 14px Gauge,sans-serif' }, wheel, String(d));
  }
  ticks.forEach((d, i) => make('path', { d, 'stroke-width': [0.7, 1, 1.6][i], style: `stroke:var(--${i === 2 ? 'foreground' : 'muted-foreground'})` }, wheel));
  const needle = make('path', { 'stroke-width': 3, 'stroke-linecap': 'round' }, wheel);

  const last = { left: 52, right: 100 };
  const marks = (['left', 'right'] as const).map((side) => {
    const g = make('g', { style: 'cursor:pointer' }, wheel);
    make('circle', { r: 17, style: 'fill:#1c2024f0;filter:drop-shadow(0 2px 6px #0007)' }, g);
    const text = make('text', { y: 5, 'text-anchor': 'middle', style: 'font:700 14px PanelUI,sans-serif' }, g, side === 'left' ? '左' : '右');
    return { g, side, text };
  });
  // the figure goes with the needle, outside the scale, where the finger does not cover it
  const label = make('g', {}, root);
  make('rect', { x: -33, y: -21, width: 66, height: 42, rx: 12, style: 'fill:#1c2024f0;filter:drop-shadow(0 4px 10px #0007)' }, label);
  const figure = make('text', { y: 10, 'text-anchor': 'middle', style: `font:${FIGURE};fill:var(--foreground)` }, label);

  /** held by a finger or a pressed mouse; the mouse only over it; ms left after a key */
  let held = false, over = false, left = 0;
  let centre = { x: 0, y: 0, k: 1, r: 46 };
  const far = (x: number, y: number) => Math.hypot(x - centre.x, y - centre.y);
  /** the figure a point of the screen lies at; past the ends it is under 0 or over TURN */
  const direction = (x: number, y: number) => {
    const dir = (Math.atan2(centre.y - y, x - centre.x) * 180) / Math.PI;
    const spare = (360 - TURN) / 2;
    return ((((ZERO - dir + spare) % 360) + 360) % 360) - spare;
  };
  /** the strength of the mark a finger is on, else null */
  const markAt = (x: number, y: number) => {
    const on = marks.find(({ side }) => {
      const [mx, my] = at(MARKS * centre.k, last[side]);
      return Math.hypot(x - centre.x - mx, y - centre.y - my) < 18 * centre.k;
    });
    return on ? last[on.side] : null;
  };
  /**
   * The figure a finger points at that came down on the handle at (x0, y0): the way it has gone, which out on the scale is
   * the figure under it. One rule all the way, a degree for a degree, so that nothing jumps where the scale begins.
   * Null while it has hardly left, or goes where there is no scale.
   */
  const reading = (x: number, y: number, x0 = centre.x, y0 = centre.y) => {
    const out = Math.min(1, far(x, y) / (INNER * centre.k));
    // from the point of touch at first, from the handle's middle on the scale
    const [ox, oy] = [x0 + (centre.x - x0) * out, y0 + (centre.y - y0) * out];
    if (Math.hypot(x - ox, y - oy) < 12) return null;
    const to = direction(x + centre.x - ox, y + centre.y - oy);
    return out < 1 && (to < -25 || to > TURN + 25) ? null : Math.max(0, Math.min(TURN, to));
  };
  const hold = () => {
    held = true;
  };
  /** let go: it is gone at once, and the strength is kept for the marks */
  const release = () => {
    held = over = false;
    left = 0;
    if (!use.shooting()) return;
    const a = use.angle();
    if (a >= LEFT[0] && a <= LEFT[1]) last.left = a;
    else if (a >= RIGHT) last.right = a;
  };

  // the mouse can also press on the scale itself
  let drag: number | null = null;
  const point = (e: PointerEvent) => {
    const to = markAt(e.clientX, e.clientY) ?? reading(e.clientX, e.clientY);
    if (to !== null) use.turnTo(Math.round(to));
  };
  wheel.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    wheel.setPointerCapture(e.pointerId);
    drag = e.pointerId;
    hold();
    point(e);
  });
  wheel.addEventListener('pointermove', (e) => drag === e.pointerId && point(e));
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const)
    wheel.addEventListener(type, (e) => {
      if (drag !== e.pointerId) return;
      drag = null;
      release();
      over = type === 'pointerup' && e.pointerType === 'mouse';
    });
  window.addEventListener('pointermove', (e) => {
    if (!over || held) return;
    const d = far(e.clientX, e.clientY), a = direction(e.clientX, e.clientY);
    if (d > centre.r + 8 && (d > OUTER * centre.k + 8 || a < -12 || a > TURN + 12)) release();
  });
  let rolled = 0;
  /** a mouse wheel or two fingers on a pad: a degree for every notch */
  const roll = (e: WheelEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    rolled -= e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY;
    const by = Math.trunc(rolled / 40);
    rolled -= by * 40;
    if (by) use.turnTo(Math.round(use.angle()) + Math.max(-3, Math.min(3, by)));
    over = true;
  };
  wheel.addEventListener('wheel', roll, { passive: false });

  let drawn = '';
  let shown = 0;
  const tick = (ms: number) => {
    const goal = use.angle();
    if (left > 0 && (left -= ms) <= 0 && !held && !over) release();
    const c = held || over || left > 0 ? use.place() : null;
    root.style.visibility = c ? 'visible' : 'hidden';
    wheel.style.pointerEvents = c ? 'auto' : 'none';
    root.setAttribute('aria-valuenow', String(Math.round(goal)));
    // it never jumps while it is seen
    shown = c ? shown + Math.max(-SWEEP * ms, Math.min(SWEEP * ms, goal - shown)) : goal;
    if (!c) return;
    const angle = shown;
    // clear of a handle that is large on the screen
    const k = Math.max(1, (c.r + 45) / INNER);
    centre = { ...c, k };
    const now = [f1(c.x), f1(c.y), f1(k), f1(angle), use.shooting(), last.left, last.right].join();
    if (now === drawn) return;
    drawn = now;
    wheel.setAttribute('transform', `translate(${f1(c.x)} ${f1(c.y)}) scale(${k.toFixed(3)})`);
    const [lx, ly] = at(OUTER * k + 34, angle);
    label.setAttribute('transform', `translate(${f1(Math.min(innerWidth - 41, Math.max(41, c.x + lx)))} ${f1(Math.max(30, c.y + ly))})`);
    const ink = use.shooting() ? 'var(--highlight)' : 'var(--muted-foreground)';
    const [a, b] = [at(INNER, angle), at(OUTER, angle)];
    filled.setAttribute('d', arc(R - 21, 0, Math.max(0.1, angle)));
    needle.setAttribute('d', `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`);
    filled.style.stroke = needle.style.stroke = ink;
    figure.textContent = `${Math.round(angle)}`;
    for (const { g, side, text } of marks) {
      g.setAttribute('transform', `translate(${at(MARKS, last[side]).map(f1).join(' ')})`);
      text.style.fill = use.shooting() && Math.round(goal) === last[side] ? 'var(--highlight)' : 'var(--foreground)';
    }
  };
  return { hold, release, hover: () => (over = true), key: () => (left = KEY_STAY), tick, reading, markAt, roll, last };
}
