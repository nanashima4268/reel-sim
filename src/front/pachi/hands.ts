import { Vector3 } from 'three';
import { strength, TURN, type Table } from '../../engine/pachi/table.ts';
import type { PachiCabinet } from './photo-cabinet.ts';
import { BOWL, front } from './deck-shape.ts';
import { FRAME as F } from './chassis.ts';
import { handleDial } from './handle-dial.ts';
import type { PachiSound } from './sound.ts';
import type { TrayBalls } from './tray-balls.ts';

/** ms: the handle's spring back to its rest and the hand's turn from there; a button under the finger and back up (all provisional) */
const TIME = { back: 160, turn: 260, down: 35, up: 90, slide: 120 };
/** how far the push button sinks (measured), and the small keys (mm, provisional) */
const SINK = { button: 7, key: 1.8, purge: 3, stop: 2.5, slide: 28 };

/** ms a still finger is on the handle until the scale comes, and until letting go no longer counts as a tap; and on a mark until it is taken */
const HOLD = { show: 160, look: 450, mark: 180 };

type Key = 'handle' | 'stop' | 'button' | 'lend' | 'back' | 'purge' | 'slide';

/**
 * What the player's hands do at the deck. The handle stays where it was turned to and shoots; a tap lets it go, another
 * tap turns it to the same place again (docs/decisions/0035-aurora-route.md). Balls and money are the engine's (purse.ts).
 */
export function bindHands(canvas: HTMLCanvasElement, cab: PachiCabinet, table: Table, trays: TrayBalls, sound: PachiSound) {
  const { deck, camera } = cab;
  const purse = table.purse!;
  const s = {
    /** where the handle is, where it was set to (degrees), and whether the hand is on it */
    angle: 0, set: 0, on: false,
    held: new Map<number | string, Key>(),
    /** how far each key is down, 0-1 */
    down: { stop: 0, button: 0, lend: 0, back: 0, purge: 0, slide: 0 },
  };
  const is = (key: Key) => [...s.held.values()].includes(key);

  // --- where they are, and how near a finger has to come (mm)
  const at = new Vector3(), turn = new Vector3();
  const targets: [Key, () => Vector3, number][] = [
    ['stop', () => deck.stop.getWorldPosition(at), 9],
    ['handle', () => deck.grip.getWorldPosition(at), 46],
    ['button', () => deck.button.getWorldPosition(at), 40],
    ['lend', () => at.copy(deck.lend.rest), 13],
    ['back', () => at.copy(deck.back.rest), 13],
    ['purge', () => at.copy(deck.purge.position), 15],
    ['slide', () => at.copy(deck.slide.position), 22],
  ];
  const screen = (p: Vector3) => {
    const r = canvas.getBoundingClientRect();
    p.project(camera);
    return { x: r.left + ((p.x + 1) / 2) * r.width, y: r.top + ((1 - p.y) / 2) * r.height };
  };
  const find = (e: MouseEvent): Key | null => {
    let best: Key | null = null, least = 1;
    for (const [key, where, r] of targets) {
      const c = screen(where());
      // a small key gets some room round it, but no more than its neighbour leaves
      const reach = Math.max(r / cab.control.mmPerPixel, key === 'handle' || key === 'button' ? 0 : 18);
      const d = Math.hypot(e.clientX - c.x, e.clientY - c.y) / reach;
      if (d < least) [best, least] = [key, d];
    }
    return best;
  };

  // --- what they do
  const press = (key: Key, by: number | string) => {
    s.held.set(by, key);
    if (key !== 'handle') sound.key(key === 'button' ? 'push' : key === 'slide' ? 'latch' : 'key');
    if (key === 'lend') sound.answer(purse.lend());
    else if (key === 'back') sound.answer(purse.eject() !== null);
    else if (key === 'purge') purse.s.purge = true;
    else if (key === 'slide') {
      purse.s.drain = !purse.s.drain;
      trays.slide(purse.s.drain);
    }
  };
  const letGo = (by: number | string) => {
    const key = s.held.get(by);
    s.held.delete(by);
    if (key && key !== 'slide' && key !== 'handle') sound.key(key === 'button' ? 'push' : 'key', false);
    if (key === 'purge') purse.s.purge = is('purge');
  };
  const turnTo = (angle: number) => {
    s.set = Math.max(0, Math.min(TURN, angle));
    s.on = s.set > 0;
  };
  const toggle = () => (s.on = !s.on && s.set > 0);
  const scoop = () => {
    const n = purse.scoop();
    if (!n) return;
    trays.scoop(n);
    sound.scoop(n);
  };

  const grip = () => screen(deck.grip.getWorldPosition(turn));
  const dial = handleDial({
    angle: () => s.set,
    shooting: () => s.on,
    place: () => {
      const c = grip();
      const r = canvas.getBoundingClientRect();
      return c.x > r.left && c.x < r.right && c.y > r.top && c.y < r.bottom ? { ...c, r: 46 / cab.control.mmPerPixel } : null;
    },
    turnTo: (angle) => turnTo(angle),
  });

  // --- fingers: before the view's own handling, which would turn the machine
  /** `mark`: the mark the finger is on and since when it is still there */
  let grab: { id: number; x: number; y: number; at: number; moved: boolean; mark: { to: number; at: number; x: number; y: number } | null } | null = null;
  // a finger held on the machine selects no text of the page and calls up no menu
  document.body.style.cssText += ';user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent';
  canvas.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || e.shiftKey) return;
    const key = find(e);
    if (!key) return;
    e.stopImmediatePropagation();
    if (e.isTrusted) canvas.setPointerCapture(e.pointerId);
    if (key === 'handle') {
      if (!grab) grab = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now(), moved: false, mark: null };
    } else press(key, e.pointerId);
  }, true);
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType === 'mouse' && !e.buttons && find(e) === 'handle') dial.hover();
    if (grab?.id !== e.pointerId) return;
    if (!grab.moved && Math.hypot(e.clientX - grab.x, e.clientY - grab.y) < 6) return;
    grab.moved = true;
    dial.hold();
    // a mark lies on the way to the scale: it counts when the finger rests on it or lets go there
    const mark = dial.markAt(e.clientX, e.clientY);
    if (mark === null) grab.mark = null;
    else if (grab.mark?.to !== mark || Math.hypot(e.clientX - grab.mark.x, e.clientY - grab.mark.y) > 3) grab.mark = { to: mark, at: performance.now(), x: e.clientX, y: e.clientY };
    else if (performance.now() - grab.mark.at > HOLD.mark) return;
    const to = dial.reading(e.clientX, e.clientY, grab.x, grab.y);
    if (to !== null) turnTo(Math.round(to));
  });
  const end = (e: PointerEvent) => {
    letGo(e.pointerId);
    if (grab?.id !== e.pointerId) return;
    // a long hold only looks at the scale
    if (grab.mark && e.type === 'pointerup') turnTo(grab.mark.to);
    if (!grab.moved && e.type === 'pointerup' && performance.now() - grab.at < HOLD.look) toggle();
    grab = null;
    dial.release();
  };
  canvas.addEventListener('wheel', (e) => find(e) === 'handle' && dial.roll(e), { capture: true, passive: false });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(type, end);

  // --- keys
  const KEYS: Record<string, Key> = { Space: 'button', KeyL: 'lend', KeyS: 'stop' };
  window.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.('button, input, select, textarea, a, [role="dialog"]')) return;
    const by = e.shiftKey ? 0.25 : 1;
    if (e.code === 'ArrowRight' || e.code === 'ArrowUp') turnTo((s.on ? s.set : 0) + by);
    else if (e.code === 'ArrowLeft' || e.code === 'ArrowDown') turnTo((s.on ? s.set : 0) - by);
    else if (e.code === 'Enter') !e.repeat && toggle();
    else if (e.code === 'KeyU') !e.repeat && scoop();
    else if (KEYS[e.code]) !e.repeat && press(KEYS[e.code], e.code);
    else return;
    if (/^(Arrow|Enter)/.test(e.code)) dial.key();
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => letGo(e.code));
  window.addEventListener('blur', () => {
    for (const by of [...s.held.keys()]) letGo(by);
    grab = null;
    dial.release();
  });

  /** a tap on the balls of the lower tray lifts a handful into the upper one */
  const pick = (e: PointerEvent) => {
    const mid = screen(at.set((BOWL.x0 + BOWL.x1) / 2, F.lower[1] - 45, front(0, F.lower[1]) - 40));
    const k = 1 / cab.control.mmPerPixel;
    return Math.abs(e.clientX - mid.x) < 175 * k && Math.abs(e.clientY - mid.y) < 26 * k ? scoop : undefined;
  };

  const toward = (from: number, to: number, step: number) => from + Math.max(-step, Math.min(step, to - from));
  const tick = (ms: number) => {
    const to = s.on ? s.set : 0;
    s.angle = toward(s.angle, to, (TURN * ms) / (to < s.angle ? TIME.back : TIME.turn));
    // the wire of the stop button cuts the shots while the hand stays on
    table.power = is('stop') ? 0 : strength(s.angle);
    for (const key of ['stop', 'button', 'lend', 'back', 'purge'] as const) s.down[key] = toward(s.down[key], is(key) ? 1 : 0, ms / (is(key) ? TIME.down : TIME.up));
    s.down.slide = toward(s.down.slide, purse.s.drain ? 1 : 0, ms / TIME.slide);

    deck.grip.rotation.z = (-s.angle * Math.PI) / 180;
    deck.button.position.z = deck.buttonRest - SINK.button * s.down.button;
    deck.glow.value = 1 + 0.5 * s.down.button;
    deck.stop.position.z = deck.stopRest - SINK.stop * s.down.stop;
    deck.purge.position.y = deck.purgeRest - SINK.purge * s.down.purge;
    for (const key of ['lend', 'back'] as const) deck[key].key.position.copy(deck[key].rest).addScaledVector(deck.keyWay, -SINK.key * s.down[key]);
    deck.slide.position.x = deck.slideRest + SINK.slide * s.down.slide;
    deck.lid.position.x = deck.lidRest + 32 * s.down.slide;
    deck.lend.lamp.emissiveIntensity = purse.canLend ? 0.55 : 0;
    deck.back.lamp.emissiveIntensity = purse.s.card !== null && !purse.s.lent ? 0.55 : 0;
    deck.card.show(purse.s.card);
    // a tap passes without it
    if (grab && performance.now() - grab.at > HOLD.show) dial.hold();
    if (grab?.mark && performance.now() - grab.mark.at > HOLD.mark) turnTo(grab.mark.to);
    dial.tick(ms);
  };
  return { s, dial, press, letGo, turnTo, toggle, scoop, pick, tick };
}
export type Hands = ReturnType<typeof bindHands>;
