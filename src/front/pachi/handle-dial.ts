import { TURN } from '../../engine/pachi/table.ts';

/**
 * The scale that opens round the handle under a finger or the mouse: the handle itself is too small on a phone to be set to
 * a degree. The finger points at a figure, or steps by one; two marks lead back to the strengths last used on each side.
 */
const SVG = 'http://www.w3.org/2000/svg';
/** px: radius of the scale's middle and its width; the direction of 0 degrees (anticlockwise from the right) */
const R = 128, BAND = 54, ZERO = 200;
/** ms it stays after the last touch, and after the mouse has left */
const STAY = { touch: 3000, mouse: 500 };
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
  root.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;overflow:visible;opacity:0;transition:opacity .12s;pointer-events:none;touch-action:none;user-select:none;-webkit-user-select:none;font-family:PanelUI,system-ui,sans-serif;outline:none';
  for (const [k, v] of Object.entries({ role: 'slider', tabindex: '0', 'aria-label': 'ハンドルの強さ', 'aria-valuemin': '0', 'aria-valuemax': String(TURN) })) root.setAttribute(k, v);
  document.body.append(root);

  const wheel = make('g', {}, root);
  const band = make('path', { d: arc(R, -6, TURN + 6), fill: 'none', stroke: '#081426', 'stroke-opacity': 0.88, 'stroke-width': BAND }, wheel);
  band.style.cursor = 'grab';
  const filled = make('path', { fill: 'none', 'stroke-width': 4 }, wheel);
  let ticks = ['', '', ''];
  for (let d = 0; d <= TURN; d++) {
    const kind = d % 10 === 0 ? 2 : d % 5 === 0 ? 1 : 0;
    const [a, b] = [at(R - 19, d), at(R - [14, 10, 5][kind], d)];
    ticks[kind] += `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`;
    if (d % 20 === 0) make('text', { x: f1(at(R + 11, d)[0]), y: f1(at(R + 11, d)[1] + 4), fill: '#cfe6ff', 'font-size': 11, 'text-anchor': 'middle' }, wheel, String(d));
  }
  ticks.forEach((d, i) => make('path', { d, stroke: '#cfe6ff', 'stroke-width': [0.7, 1, 1.8][i], 'stroke-opacity': [0.6, 0.85, 1][i] }, wheel));
  const needle = make('path', { 'stroke-width': 3, 'stroke-linecap': 'round' }, wheel);

  const last = { left: 52, right: 100 };
  const button = (parent: Element, label: string, press: () => void) => {
    const g = make('g', { role: 'button', 'aria-label': label }, parent);
    g.style.cursor = 'pointer';
    g.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      press();
    });
    return g;
  };
  const marks = (['left', 'right'] as const).map((side) => {
    const g = button(wheel, side === 'left' ? '前の左打ちの強さ' : '前の右打ちの強さ', () => set(last[side]));
    make('circle', { r: 21, fill: 'transparent' }, g);
    make('circle', { r: 14, fill: '#0d1c36', stroke: '#6ff0b8', 'stroke-width': 1.2 }, g);
    make('text', { y: 4.5, 'font-size': 13, 'font-weight': 700, fill: '#6ff0b8', 'text-anchor': 'middle' }, g, side === 'left' ? '左' : '右');
    return { g, side };
  });

  // the figure, where no finger covers it, between two keys of one degree each
  const box = make('g', {}, root);
  make('rect', { x: -80, y: -27, width: 160, height: 54, rx: 14, fill: '#081426', 'fill-opacity': 0.92, stroke: '#35608f' }, box);
  const figure = make('text', { y: 5, 'font-size': 26, 'font-weight': 700, fill: '#fff', 'text-anchor': 'middle' }, box);
  const state = make('text', { y: 20, 'font-size': 10, 'text-anchor': 'middle' }, box);
  let repeat = 0;
  const letUp = () => clearTimeout(repeat);
  for (const [x, by] of [[-56, -1], [56, 1]]) {
    const g = button(box, by < 0 ? '1度弱く' : '1度強く', () => {
      const go = (wait: number) => {
        set(use.angle() + by);
        repeat = window.setTimeout(go, wait, 110);
      };
      letUp();
      go(420);
    });
    make('rect', { x: x - 24, y: -27, width: 48, height: 54, fill: 'transparent' }, g);
    make('path', { d: `M${x - 8} 0H${x + 8}${by > 0 ? `M${x} -8V8` : ''}`, stroke: '#9fd0ff', 'stroke-width': 3, 'stroke-linecap': 'round' }, g);
  }
  for (const type of ['pointerup', 'pointercancel', 'blur']) window.addEventListener(type, letUp);

  let left = 0;
  let over = false;
  let centre = { x: 0, y: 0 };
  const show = (mouse = false) => (left = Math.max(left, mouse ? STAY.mouse : STAY.touch));
  function set(angle: number) {
    use.turnTo(Math.round(angle));
    show();
  }
  /** the figure a point of the screen lies at */
  const reading = (x: number, y: number) => {
    const dir = (Math.atan2(centre.y - y, x - centre.x) * 180) / Math.PI;
    // measured from the middle of the part that has no scale, so that both ends hold
    const turned = (((ZERO - dir + (360 - TURN) / 2) % 360) + 360) % 360 - (360 - TURN) / 2;
    return Math.max(0, Math.min(TURN, turned));
  };
  let drag: { id: number; off: number } | null = null;
  band.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    band.setPointerCapture(e.pointerId);
    // near the needle the finger takes hold of it as it is; elsewhere the needle comes to the finger
    const off = use.angle() - reading(e.clientX, e.clientY);
    drag = { id: e.pointerId, off: Math.abs(off) < 7 ? off : 0 };
    set(reading(e.clientX, e.clientY) + drag.off);
  });
  band.addEventListener('pointermove', (e) => {
    if (drag?.id === e.pointerId) set(reading(e.clientX, e.clientY) + drag.off);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) band.addEventListener(type, () => (drag = null));
  root.addEventListener('pointerenter', (e) => (over = e.pointerType === 'mouse'));
  root.addEventListener('pointerleave', () => (over = false));
  root.addEventListener('focus', () => root.matches(':focus-visible') && show());
  let rolled = 0;
  /** a mouse wheel or two fingers on a pad: a degree for every notch */
  const roll = (e: WheelEvent) => {
    e.preventDefault();
    e.stopImmediatePropagation();
    rolled -= e.deltaMode ? Math.sign(e.deltaY) * 40 : e.deltaY;
    const by = Math.trunc(rolled / 40);
    rolled -= by * 40;
    if (by) set(use.angle() + Math.max(-3, Math.min(3, by)));
    show(true);
  };
  root.addEventListener('wheel', roll, { passive: false });

  let drawn = '';
  const tick = (ms: number) => {
    if (drag || over) show(true);
    const angle = use.angle();
    if (!drag && use.shooting()) {
      if (angle >= LEFT[0] && angle <= LEFT[1]) last.left = angle;
      else if (angle >= RIGHT) last.right = angle;
    }
    left = Math.max(0, left - ms);
    const c = left > 0 ? use.place() : null;
    const open = !!c;
    root.style.opacity = open ? '1' : '0';
    band.style.pointerEvents = box.style.pointerEvents = open ? 'auto' : 'none';
    for (const { g } of marks) g.style.pointerEvents = open ? 'auto' : 'none';
    root.setAttribute('aria-valuenow', String(Math.round(angle)));
    if (!c) return;
    centre = c;
    // clear of a handle that is large on the screen
    const k = Math.max(1, (c.r + 45) / (R - BAND / 2));
    const x = Math.max(90, c.x - (R + 52) * k), y = Math.max(40, c.y - (R + 16) * k);
    const now = [f1(c.x), f1(c.y), f1(k), f1(angle), use.shooting(), last.left, last.right].join();
    if (now === drawn) return;
    drawn = now;
    wheel.setAttribute('transform', `translate(${f1(c.x)} ${f1(c.y)}) scale(${k.toFixed(3)})`);
    box.setAttribute('transform', `translate(${f1(x)} ${f1(y)})`);
    const ink = use.shooting() ? '#ff8a2a' : '#8b98a8';
    filled.setAttribute('d', arc(R - 22, 0, Math.max(0.1, angle)));
    const [a, b] = [at(R - 26, angle), at(R + 24, angle)];
    needle.setAttribute('d', `M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}`);
    filled.setAttribute('stroke', ink);
    needle.setAttribute('stroke', ink);
    figure.textContent = `${Math.round(angle)}°`;
    state.textContent = use.shooting() ? '発射中' : '停止中';
    state.setAttribute('fill', ink);
    for (const { g, side } of marks) g.setAttribute('transform', `translate(${at(R - 49, last[side]).map(f1).join(' ')})`);
  };
  return { show, tick, reading, roll, reach: R - BAND / 2, last };
}
