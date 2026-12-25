/**
 * What a pachinko machine's balls sound like: computed from what strikes what and how fast, as with the medals
 * (medal-sound.ts). No recording goes in. Spectra, decays, the order of a shot's sounds and the levels between them
 * follow a recording of balls alone (docs/research/pachinko-ball-sound.md).
 * Pure: sound.ts plays it through Web Audio, tools/ball-sound.ts mixes the same voices offline to measure them.
 */
import type { Touch } from '../../engine/pachi/physics.ts';
import { body, CONTACT, normal, random, type Rng, Take, type Voice } from '../medal-sound.ts';

/** levels of the kinds, set against the recording by tools/ball-sound.ts */
export const LEVEL = { nail: 0.5, wall: 0.24, wheel: 0.24, glass: 0.16, board: 0.2, ball: 0.3, hammer: 0.19, ride: 0.19, cup: 0.4, out: 0.13, tray: 0.62, steel: 0.42, gutter: 0.16, grab: 0.16, key: 0.22, push: 0.55, latch: 0.3 };
const VARIANTS = { nail: 12, wall: 5, wheel: 4, glass: 4, board: 4, hammer: 3, ride: 3, cup: 4, out: 4, tray: 8, steel: 8, gutter: 4 } as const;

/** a brass nail in plywood: the pin itself rings for a moment (its length above the board sets the pitch), and the wood round it */
const WOOD = body(211, 70, 2300, 17500, (hz) => 0.034 * (hz / 4000) ** -0.3, 7200, 2.1);
const PINNED = (r: Rng, own: number) => [
  { hz: 3650 * own, t60: 0.034 + 0.01 * r(), gain: 0.5 },
  { hz: 3650 * own * 1.012, t60: 0.03, gain: 0.3 },
  { hz: 6100 * own, t60: 0.026, gain: 0.42 },
  { hz: 9800 * own, t60: 0.018, gain: 0.3 },
];
// clear resin parts screwed to the board
const RESIN = body(223, 44, 900, 12000, (hz) => 0.032 * (hz / 1000) ** -0.4, 3300, 2);
const VANE = body(227, 30, 1400, 12000, (hz) => 0.026 * (hz / 2000) ** -0.4, 4400, 1.7);
const GLASS = body(229, 40, 700, 11000, (hz) => 0.05 * (hz / 1000) ** -0.45, 2300, 2);
const BOARD = body(233, 44, 240, 5200, (hz) => 0.045 * (hz / 400) ** -0.5, 900, 1.8);
// the upper and lower trays: big mouldings, hollow below
const TRAY = body(239, 80, 300, 9000, (hz) => 0.06 * (hz / 500) ** -0.55, 720, 1.7);
// the frame and door, which the hammer shakes
const FRAME: [hz: number, t60: number, gain: number][] = [[92, 0.09, 0.55], [143, 0.09, 0.7], [176, 0.1, 0.9], [254, 0.07, 0.6]];
const BRACKET: [hz: number, t60: number, gain: number][] = [[347, 0.05, 0.3], [400, 0.06, 0.6], [489, 0.055, 0.65], [589, 0.045, 0.45], [664, 0.045, 0.5], [725, 0.04, 0.35]];
const modes = (list: typeof FRAME, r: Rng) => list.map(([hz, t60, gain]) => ({ hz: hz * (1 + 0.012 * normal(r)), t60, gain: gain * (0.75 + 0.5 * r()) }));

/** two balls: steel on steel, far too stiff to ring in the audible range; only the click is heard, and what they lie in */
function steel(t: Take, r: Rng, at: number, gain: number) {
  t.click(at, 0.5 * gain, CONTACT.steel);
  t.modes(WOOD(r), at, 0.42 * gain, CONTACT.steel);
}

/** name and samples of each sound */
export function* ballBank(rate: number): Generator<[string, Float32Array] | null> {
  const make = (name: keyof typeof VARIANTS, seconds: number, draw: (t: Take, r: Rng, i: number) => void, seed: number): [string, Float32Array][] =>
    Array.from({ length: VARIANTS[name] }, (_, i) => {
      const t = new Take(rate, seconds);
      draw(t, random(seed + i), i);
      return [`${name}${i}`, t.done()];
    });
  yield* make('nail', 0.06, (t, r) => {
    const own = 0.92 + 0.34 * r();
    t.click(0, 0.6, CONTACT.steel);
    t.modes(PINNED(r, own), 0, 0.8, CONTACT.steel);
    t.modes(WOOD(r), 0, 0.85, CONTACT.steel);
  }, 1300);
  yield* make('wall', 0.07, (t, r) => {
    t.click(0, 0.4, CONTACT.plastic);
    t.modes(RESIN(r), 0, 0.7, CONTACT.plastic);
  }, 1320);
  yield* make('wheel', 0.09, (t, r) => {
    t.click(0, 0.3, CONTACT.plastic);
    t.modes(VANE(r), 0, 0.7, CONTACT.plastic);
    // the wheel rocks on its nail
    t.modes(PINNED(r, 0.86), 0.011 + 0.006 * r(), 0.16, CONTACT.steel);
  }, 1330);
  yield* make('glass', 0.08, (t, r) => {
    t.click(0, 0.35, CONTACT.steel);
    t.modes(GLASS(r), 0, 0.7, CONTACT.plastic / 2);
  }, 1340);
  yield* make('board', 0.08, (t, r) => t.modes(BOARD(r), 0, 0.8, CONTACT.face), 1350);
  yield* make('hammer', 0.3, (t, r) => {
    // the plunger throws the ball (a bright tick over the door's low thump), then falls back on its stop 22 ms later
    t.modes(modes(FRAME, r), 0, 1, 1e-3);
    t.click(0.001, 0.22, CONTACT.steel);
    t.modes(WOOD(r), 0.001, 0.2, CONTACT.steel);
    const back = 0.021 + 0.003 * r();
    t.modes(modes(FRAME, r).slice(2), back, 0.62, 1e-3);
    t.modes(modes(BRACKET, r), back, 0.55, 3e-4);
  }, 1360);
  for (let i = 0; i < VARIANTS.ride; i++) {
    // up the rail: the ball chatters between rail and glass, more and more, until it leaves the end
    const r = random(1370 + i);
    const t = new Take(rate, 0.3);
    for (let when = 0; when < 0.24; when += -Math.log(1 - r()) / 420) {
      const g = (0.35 + 0.65 * (when / 0.24)) * Math.exp(Math.min(1.1, 0.6 * normal(r)));
      t.click(when, 0.35 * g, CONTACT.steel);
      t.modes(WOOD(r), when, 0.3 * g, CONTACT.steel);
      if (r() < 0.2) t.modes(GLASS(r), when, 0.22 * g, CONTACT.plastic / 2);
    }
    yield [`ride${i}`, t.done()];
    yield null;
  }
  yield* make('cup', 0.16, (t, r) => {
    // into a mouth: the back wall, the floor of the cup, then past the switch into the channel behind
    let when = 0;
    for (const g of [1, 0.75, 0.5]) {
      t.click(when, 0.25 * g, CONTACT.plastic);
      t.modes(RESIN(r), when, 0.7 * g, CONTACT.plastic);
      t.modes(BOARD(r), when, 0.5 * g, CONTACT.face);
      when += 0.018 + 0.022 * r();
    }
  }, 1380);
  yield* make('out', 0.2, (t, r) => {
    let when = 0;
    for (const g of [1, 0.6, 0.45]) {
      t.modes(BOARD(r), when, 0.9 * g, CONTACT.face);
      when += 0.03 + 0.03 * r();
    }
  }, 1390);
  yield* make('tray', 0.12, (t, r) => {
    t.click(0, 0.16, CONTACT.plastic);
    t.modes(TRAY(r), 0, 0.9, CONTACT.plastic * (1 + r()));
  }, 1400);
  yield* make('steel', 0.09, (t, r, i) => {
    let when = 0, g = 1;
    for (let k = 0; k <= i % 3; k++) {
      steel(t, r, when, g);
      when += 0.002 + 0.005 * r();
      g *= 0.45 + 0.3 * r();
    }
    // through the pile into the tray
    t.modes(TRAY(r), 0.0003, 0.34, CONTACT.plastic);
  }, 1420);
  // past the counter's switch, in the channel under the tray
  yield* make('gutter', 0.08, (t, r) => {
    t.modes(RESIN(r), 0, 0.5, CONTACT.plastic);
    t.modes(TRAY(r), 0, 0.5, CONTACT.face);
    steel(t, r, 0.004 * r(), 0.3);
  }, 1440);
  {
    // fingers through a pile of balls: many small clicks, denser in the middle
    const r = random(1460);
    const t = new Take(rate, 0.75);
    for (let when = 0; when < 0.68; when += -Math.log(1 - r()) / 420) {
      const g = Math.sin((Math.PI * when) / 0.7) * Math.exp(Math.min(1.2, 0.8 * normal(r)));
      steel(t, r, when, g);
      if (r() < 0.25) t.modes(TRAY(r), when, 0.2 * g, CONTACT.plastic);
    }
    yield ['grab', t.done()];
  }
  yield null;
  for (const [name, seed, low] of [['key', 1470, 0.35], ['keyup', 1471, 0.2], ['push', 1472, 1.1], ['pushup', 1473, 0.6], ['latch', 1474, 0.5]] as const) {
    // switches and moulded keys on their stops
    const r = random(seed);
    const t = new Take(rate, 0.14);
    t.click(0, 0.3, CONTACT.plastic);
    t.modes(RESIN(r), 0, 0.6, CONTACT.plastic);
    t.modes(TRAY(r), 0.002, low, CONTACT.face);
    if (name === 'latch') t.modes(RESIN(r), 0.016, 0.5, CONTACT.plastic);
    yield [name, t.done()];
  }
}

/** what the player hears of the board: behind glass, and the rest of the frame round it; a little of the hall */
export function cabinetRoom(rate: number): [Float32Array, Float32Array] {
  return [0, 1].map((side) => {
    const r = random(1500 + side);
    const d = new Float32Array(Math.round(rate * 0.08));
    d[0] = 1;
    for (const [ms, g] of [[0.35, 0.3], [0.8, -0.22], [1.5, 0.2], [2.6, 0.14], [4.4, 0.1]]) d[Math.round(rate * 0.001 * ms * (1 + 0.12 * (r() - 0.5)))] += g;
    let low = 0;
    for (let i = Math.round(rate * 0.003); i < d.length; i++) {
      low += 0.4 * (2 * r() - 1 - low);
      d[i] += low * 0.045 * 10 ** ((-1.6 * i) / rate / 0.08);
    }
    return d;
  }) as [Float32Array, Float32Array];
}

const share = (n: number, k: number) => {
  const s = Math.sin(n * 91.7 + k * 47.3) * 24634.6345;
  return s - Math.floor(s);
};
let serial = 0;
const pick = (name: keyof typeof VARIANTS, k: number) => `${name}${Math.floor(share(k, 7) * VARIANTS[name])}`;
const side = (x: number) => Math.max(-0.4, Math.min(0.4, x / 520));
/** 1.5 m/s is full level: a ball that has fallen about 11 cm */
const force = (speed: number) => Math.min(1.4, (speed / 1500) ** 1.1);
const one = (kind: keyof typeof VARIANTS, gain: number, x: number, n = serial++, spread = 0.12): Voice => ({ sound: pick(kind, n), when: 0, gain: gain * LEVEL[kind], rate: 1 - spread / 2 + spread * share(n, 3), pan: side(x) });

/** a ball struck something on the board, at (x, y); `front` when the pane is the glass and not the board */
export function boardStrike(what: Touch, speed: number, x: number, y: number, front: boolean): Voice[] {
  // sliding along the rail is the shot's own sound
  if (speed < 90 || what === 'rail') return [];
  const f = force(speed);
  // a nail keeps its voice: every strike on it has the same pitch
  if (what === 'nail') return [one('nail', f, x, Math.round(x / 9) * 131 + Math.round(y / 9), 0.02)];
  if (what === 'ball') return [{ ...one('steel', f, x), gain: LEVEL.ball * f }];
  return [one(what === 'pane' ? (front ? 'glass' : 'board') : what, f, x)];
}

/** the launcher, below on the right: hammer, and the ball up the rail for `ride` s */
export function shot(strength: number): Voice[] {
  const f = 0.8 + 0.3 * Math.min(1, Math.max(0, (strength - 2400) / 1300));
  const n = serial++;
  return [
    { ...one('hammer', f, 0, n, 0.03), pan: 0.2 },
    { ...one('ride', f, 0, n, 0), when: 0.032, rate: 0.85 + 0.3 * (f - 0.8), pan: -0.2 },
  ];
}

/** a ball leaves the board: through a mouth, or down the hole at the bottom */
export const leaves = (x: number, mouth: boolean): Voice[] => [one(mouth ? 'cup' : 'out', 0.8 + 0.4 * share(serial, 1), x)];

/** a ball in the trays struck the plastic or another ball, mm/s */
export function trayStrike(on: 'pan' | 'ball', speed: number, x: number): Voice[] {
  const f = Math.min(1.3, (speed / 1200) ** 0.9);
  return [one(on === 'pan' ? 'tray' : 'steel', f, x, serial++, 0.16)];
}
/** a ball falls through the lower tray's drain, past the counter */
export const counted = (): Voice[] => [one('gutter', 0.7 + 0.5 * share(serial, 1), -56)];
/** hands take balls out of the lower tray; how they fall into the upper is heard from `trayStrike` */
export const grab = (n: number): Voice[] => [{ sound: 'grab', when: 0, gain: LEVEL.grab * Math.min(1, Math.sqrt(n / 60)), pan: -0.1 }];
export type Key = 'key' | 'push' | 'latch';
export const press = (key: Key, down = true): Voice[] => [{ sound: key === 'latch' ? key : key + (down ? '' : 'up'), when: 0, gain: LEVEL[key] * (down ? 1 : 0.5), pan: key === 'push' ? 0 : 0.2 }];
