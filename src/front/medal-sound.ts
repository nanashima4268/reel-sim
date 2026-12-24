/**
 * What medals sound like: every sound here is computed from what strikes what, how fast and at which angle.
 * No recording goes in. Pitches, decays, rates and balances follow measurements of real payouts (docs/research/medals.md).
 * Pure: audio.ts plays it through Web Audio, tools/medal-sound.ts mixes the same voices offline to measure them.
 *
 *   a strike = the click of the contact + the body that was struck + the medal's own ring, which lasts until it is touched
 */
import { RING } from './mint.ts';

export type Struck = 'pan' | 'wall' | 'medal';
export interface Hit {
  id: number;
  on: Struck;
  /** change of its speed, m/s */
  speed: number;
  /** 1: it lands on its face, 0: on its edge */
  flat: number;
  /** mm from the middle of the tray */
  x: number;
  /** performance.now() of the contact */
  at: number;
}
/** one sound of the bank to play; `when` in seconds from the start of whatever asked for it */
export interface Voice {
  sound: string;
  when: number;
  gain: number;
  rate?: number;
  /** -1 left to 1 right */
  pan?: number;
  /** the ring of this medal: stopped when the medal is touched again */
  ring?: number;
  /** seconds; the sound loops from `from` of its length */
  loop?: number;
  from?: number;
}

/** motor on to the first medal in the tray: 0.22 to 0.24 s in three filmed payouts, and it runs on 0.1 s after the last */
export const HOPPER_START_MS = 220;
const RUN_ON = 0.1;
/** from the hopper's disc to the outlet: part of the 0.22 s (design value) */
const DROP = 0.09;

/** overall level of each layer, set against the recordings by tools/medal-sound.ts */
const LEVEL = { pan: 0.95, wall: 0.8, medal: 1.05, ring: 0.06, eject: 0.16, chute: 0.13, stir: 0.095, motor: 0.022, slide: 0.05, slot: 0.3 };
const VARIANTS = { pan: 6, flat: 6, wall: 5, medal: 10, ring: 8, eject: 4, chute: 5, slot: 4 } as const;

const TAU = 2 * Math.PI;
export type Rng = () => number;
export function random(seed: number): Rng {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const normal = (r: Rng) => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());
/** a number of its own for medal `id`, 0 to 1 */
const own = (id: number, k: number) => {
  const s = Math.sin(id * 91.7 + k * 47.3) * 24634.6345;
  return s - Math.floor(s);
};

interface Mode {
  hz: number;
  /** seconds to fall by 60 dB */
  t60: number;
  gain: number;
  /** seconds after the contact, for what does not start with it */
  late?: number;
}
/** how much of frequency f a contact of `tau` seconds still drives (half-sine force) */
const drive = (hz: number, tau: number) => {
  const u = 2 * hz * tau;
  return Math.abs(u - 1) < 1e-3 ? Math.PI / 4 : Math.abs(Math.cos((Math.PI * u) / 2) / (1 - u * u));
};

export class Take {
  readonly data: Float32Array;
  readonly rate: number;
  constructor(rate: number, seconds: number) {
    this.rate = rate;
    this.data = new Float32Array(Math.ceil(rate * seconds));
  }
  modes(list: Mode[], at: number, gain: number, tau: number) {
    const { data, rate } = this;
    for (const { hz, t60, gain: g, late = 0 } of list) {
      const from = Math.round((at + late) * rate);
      if (hz > rate * 0.46) continue;
      const w = (TAU * hz) / rate;
      const r = 10 ** (-3 / (t60 * rate));
      const a = 2 * r * Math.cos(w);
      const b = -r * r;
      const amp = g * gain * drive(hz, tau);
      if (Math.abs(amp) < 1e-6) continue;
      // sin(w n) r^n: starts from nothing, as a struck body does
      let y1 = 0;
      let y = amp * r * Math.sin(w);
      const end = Math.min(data.length, from + Math.ceil(t60 * 1.15 * rate));
      for (let i = from + 1; i < end; i++) {
        data[i] += y;
        const next = a * y + b * y1;
        y1 = y;
        y = next;
      }
    }
  }
  /** the click itself: a force of `tau` seconds, heard as its rate of change */
  click(at: number, gain: number, tau: number) {
    const { data, rate } = this;
    const c = at * rate;
    // the force spread over at least two samples, so nothing folds back from above the band
    const n = Math.max(2.2, tau * rate * 1.5);
    for (let i = Math.max(0, Math.floor(c)); i <= Math.min(data.length - 1, c + n); i++) data[i] += gain * Math.sin((TAU * (i - c)) / n) * Math.sin((Math.PI * (i - c)) / n);
  }
  /** no step at the end; the takes of one kind are equally strong (the same energy as 10 ms at `rms`) */
  done(rms = 0.16) {
    const { data, rate } = this;
    let e = 0;
    for (const v of data) e += v * v;
    if (!e) return data; // nothing of it fits under this rate
    const g = rms / Math.sqrt(e / (0.01 * rate));
    for (let i = 0; i < data.length; i++) data[i] *= g;
    const n = Math.min(data.length, Math.round(rate * 0.004));
    for (let i = 0; i < n; i++) data[data.length - 1 - i] *= i / n;
    return data;
  }
}

/** a panel or box: many short modes. The places are the object's own; how much each speaks depends on where it is struck; it speaks best around `middle` */
export function body(seed: number, count: number, lo: number, hi: number, t60: (hz: number) => number, middle: number, octaves: number, spread = 0) {
  const r = random(seed);
  const places = Array.from({ length: count }, (_, i) => lo * (hi / lo) ** ((i + r()) / count));
  return (strike: Rng): Mode[] => places.map((hz) => ({ hz: hz * (1 + (spread ? 0.06 : 0.004) * normal(strike)), t60: t60(hz) * (0.7 + 0.6 * strike()), gain: (normal(strike) * Math.exp(-((Math.log2(hz / middle) / octaves) ** 2))) / Math.sqrt(count / 12), late: spread * strike() ** 2 }));
}
// moulded plastic: short, a low knock under it
const PAN = body(31, 80, 200, 12000, (hz) => 0.055 * (hz / 500) ** -0.5, 1900, 2.7);
const WALL = body(47, 56, 520, 12000, (hz) => 0.045 * (hz / 500) ** -0.5, 3200, 2.4);
// the relief and rims of two medals grating on each other: no pitch, a grain here and there for a few ms
const GRATE = body(53, 110, 1100, 19500, (hz) => 0.022 * (hz / 4000) ** -0.3, 11000, 3.2, 0.006);
// thin steel sheet: longer
const SHEET = body(63, 60, 600, 13000, (hz) => 0.09 * (hz / 700) ** -0.35, 3000, 2.6);
// spring, roller and lever at the hopper's mouth
const LATCH = body(79, 26, 900, 9500, () => 0.024, 3000, 2);
const BUCKET = body(95, 40, 240, 6000, (hz) => 0.05 * (hz / 500) ** -0.5, 900, 2.2);

/** the modes of one medal: two nodal lines (a pair, since no struck medal is quite round), one nodal circle */
function medal(r: Rng, t60: number): Mode[] {
  const own = 1 + 0.04 * Math.max(-2, Math.min(2, normal(r)));
  const split = 0.006 + 0.03 * r();
  return [
    { hz: RING[0] * own, t60, gain: 0.8 },
    { hz: RING[0] * own * (1 + split), t60: t60 * 0.85, gain: 0.4 + 0.5 * r() },
    { hz: RING[1] * own * (1 + 0.01 * normal(r)), t60: t60 * 0.9, gain: 0.55 },
  ];
}

/** contact times by Hertz, s: 5.2 g of steel at about 1 m/s on steel and on plastic */
export const CONTACT = { steel: 32e-6, plastic: 1.1e-4, face: 2.4e-4 };

/** a medal on others: hard and bright; it chatters, and those beneath answer, all of them damped by lying on each other */
function clink(t: Take, r: Rng, at: number, gain: number, bounces: number) {
  let when = at;
  let level = gain;
  let gap = 0.0016 + 0.0035 * r();
  for (let k = 0; k <= bounces; k++) {
    t.click(when, 0.25 * level, CONTACT.steel);
    for (let m = 0; m < 2; m++) t.modes(medal(r, 0.02 + 0.07 * r() ** 2), when, 0.2 * level * (0.5 + r()), CONTACT.steel);
    // the edges scrape over the relief for a moment
    t.modes(GRATE(r), when, 0.95 * level, CONTACT.steel);
    when += gap;
    gap *= 0.55 + 0.4 * r();
    level *= 0.45 + 0.3 * r();
  }
}

/** name and samples of each sound; null where a long one is still being made, so that the page can go on meanwhile */
export function* medalBank(rate: number): Generator<[string, Float32Array] | null> {
  for (let i = 0; i < VARIANTS.pan; i++) {
    const r = random(100 + i);
    const t = new Take(rate, 0.12);
    t.click(0, 0.5, CONTACT.plastic / 2);
    t.modes(PAN(r), 0, 0.62, CONTACT.plastic);
    t.modes(medal(r, 0.03), 0, 0.12, CONTACT.steel);
    if (i % 2) t.modes(PAN(r), 0.0022 + 0.002 * r(), 0.25, CONTACT.plastic);
    yield [`pan${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.flat; i++) {
    // on its face: air and many ribs at once, then the other side comes down
    const r = random(200 + i);
    const t = new Take(rate, 0.14);
    let when = 0;
    for (const g of [1, 0.55, 0.3]) {
      t.click(when, 0.25 * g, CONTACT.plastic);
      t.modes(PAN(r), when, 0.8 * g, CONTACT.face);
      t.modes(PAN(r), when, 0.3 * g, CONTACT.plastic / 2);
      when += (0.0025 + 0.004 * r()) * g;
    }
    yield [`flat${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.wall; i++) {
    const r = random(300 + i);
    const t = new Take(rate, 0.1);
    t.click(0, 0.5, CONTACT.plastic / 2);
    t.modes(WALL(r), 0, 0.6, CONTACT.plastic / 2);
    yield [`wall${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.medal; i++) {
    const r = random(400 + i);
    const t = new Take(rate, 0.12);
    clink(t, r, 0, 1, 1 + (i % 4));
    t.modes(PAN(r), 0.0003, 0.2, CONTACT.plastic); // through the pile into the tray
    yield [`medal${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.ring; i++) {
    const r = random(500 + i);
    const t = new Take(rate, 0.42);
    t.modes(medal(r, 0.36 + 0.08 * r()), 0, 1, CONTACT.steel);
    yield [`ring${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.eject; i++) {
    // pressed past a sprung roller, which snaps back; the lever of the counter clicks behind it
    const r = random(600 + i);
    const t = new Take(rate, 0.1);
    t.modes(LATCH(r), 0, 0.4, CONTACT.plastic);
    const snap = 0.007 + 0.003 * r();
    t.click(snap, 0.5, CONTACT.steel);
    t.modes(LATCH(r), snap, 0.8, CONTACT.steel);
    t.modes(medal(r, 0.05), snap, 0.3, CONTACT.steel);
    t.modes(BUCKET(r), snap, 0.4, CONTACT.face);
    yield [`eject${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.chute; i++) {
    const r = random(700 + i);
    const t = new Take(rate, 0.16);
    t.click(0, 0.4, CONTACT.steel);
    t.modes(SHEET(r), 0, 0.5, CONTACT.steel);
    t.modes(medal(r, 0.08), 0, 0.3, CONTACT.steel);
    const again = 0.012 + 0.012 * r();
    t.click(again, 0.2, CONTACT.steel);
    t.modes(SHEET(r), again, 0.25, CONTACT.steel);
    yield [`chute${i}`, t.done()];
  }
  for (let i = 0; i < VARIANTS.slot; i++) {
    // into the slot by hand: the edge on the slot's plate, down the rail of the selector past its two levers, into the bucket
    const r = random(800 + i);
    const t = new Take(rate, 0.42);
    t.click(0, 0.5, CONTACT.steel);
    t.modes(SHEET(r), 0, 0.5, CONTACT.steel);
    t.modes(medal(r, 0.05), 0, 0.25, CONTACT.steel);
    for (let k = 0, when = 0.03 + 0.01 * r(); k < 4; k++, when += 0.017 + 0.01 * r()) {
      t.modes(LATCH(r), when, 0.22 * (0.6 + 0.8 * r()), CONTACT.plastic);
      t.modes(SHEET(r), when, 0.08, CONTACT.plastic);
    }
    const fall = 0.2 + 0.06 * r();
    t.modes(BUCKET(r), fall, 0.3, CONTACT.face);
    clink(t, r, fall, 0.4, 3);
    yield [`slot${i}`, t.done()];
  }
  {
    // the medals in the hopper, turned over by its disc: strokes at the holes' rate, small clinks at random
    const r = random(900);
    const seconds = 2.4;
    const t = new Take(rate, seconds + 0.12);
    let k = 0;
    for (let when = 0; when < seconds; when += -Math.log(1 - r()) / 150) {
      if (++k % 12 === 0) yield null;
      const stroke = 0.55 + 0.45 * Math.cos(TAU * when * 10);
      const g = Math.exp(Math.min(1, 0.75 * normal(r))) * stroke * 0.5;
      t.click(when, 0.5 * g, CONTACT.steel);
      t.modes(medal(r, 0.02 + 0.05 * r()), when, 0.2 * g, CONTACT.steel);
      t.modes(BUCKET(r), when, 0.14 * g, CONTACT.plastic);
      t.modes(GRATE(r), when, 0.7 * g, CONTACT.steel);
    }
    yield ['stir', looped(t.data, Math.round(seconds * rate))];
  }
  {
    // its motor and gears: lines measured on an empty hopper, a little unsteady, and the grit between the teeth
    const r = random(950);
    const seconds = 2;
    const n = Math.round(seconds * rate);
    const d = new Float32Array(n);
    const lines: [number, number][] = [[127, 0.3], [314, 0.5], [393, 0.4], [655, 1], [841, 0.32], [1310, 0.12], [1497, 0.16], [1679, 0.22], [1965, 0.1], [2944, 0.12]];
    for (const [hz, g] of lines) {
      yield null;
      const w = (TAU * Math.round(hz * seconds)) / seconds;
      const ph = TAU * r();
      const wob = TAU * (4 + Math.floor(r() * 5));
      for (let i = 0; i < n; i++) d[i] += 0.5 * g * Math.sin((w * i) / rate + ph + 1.6 * Math.sin((wob * i) / rate) + 0.9 * Math.sin((TAU * 23 * i) / rate)) * (1 + 0.25 * Math.sin((TAU * 10 * i) / rate));
    }
    let low = 0;
    let last = 0;
    for (let i = 0; i < n; i++) {
      const x = 2 * r() - 1;
      low += 0.3 * (x - low);
      d[i] += 0.5 * (low - last);
      last += 0.05 * (low - last);
    }
    yield ['motor', d];
  }
  {
    // sliding over moulded ribs: grains, not hiss
    const r = random(980);
    const seconds = 1.2;
    const t = new Take(rate, seconds + 0.05);
    let k = 0;
    for (let when = 0; when < seconds; when += -Math.log(1 - r()) / 900) {
      if (++k % 60 === 0) yield null;
      const g = 0.35 * Math.abs(normal(r));
      t.click(when, g, CONTACT.plastic / 2);
      if (r() < 0.12) t.modes(WALL(r), when, 0.8 * g, CONTACT.plastic / 2);
    }
    yield ['slide', looped(t.data, Math.round(seconds * rate))];
  }
}
/** what runs over the end sounds under the beginning */
function looped(d: Float32Array, n: number) {
  const out = d.slice(0, n);
  for (let i = n; i < d.length; i++) out[i - n] += d[i];
  return out;
}

/** first reflections off the deck above, the front behind and the player's lap, then a little of the room; left and right */
export function recess(rate: number): [Float32Array, Float32Array] {
  return [0, 1].map((side) => {
    const r = random(1200 + side);
    const d = new Float32Array(Math.round(rate * 0.09));
    d[0] = 1;
    for (const [ms, g] of [[0.55, -0.3], [0.9, 0.34], [1.7, 0.24], [2.9, 0.2], [4.3, 0.15], [6.1, 0.1]]) d[Math.round(rate * 0.001 * ms * (1 + 0.12 * (r() - 0.5)))] += g;
    let low = 0;
    for (let i = Math.round(rate * 0.004); i < d.length; i++) {
      const s = i / rate;
      low += 0.45 * (2 * r() - 1 - low);
      d[i] += low * 0.05 * 10 ** (-1.5 * s / 0.09);
    }
    return d;
  }) as [Float32Array, Float32Array];
}

/**
 * A settling pile strikes hundreds of times a second, most of it under a louder strike a moment before. Tells which are
 * worth playing: the louder of what comes together, and never more than a phone can mix.
 */
export function audible() {
  let level = 0;
  let last = -Infinity;
  return ({ speed, at }: Hit) => {
    level *= Math.exp(-Math.max(0, at - last) / 45);
    last = Math.max(last, at);
    if (speed < 0.42 * level) return false;
    level = Math.max(speed, level) + 0.25 * speed;
    return true;
  };
}

const pick = (name: keyof typeof VARIANTS, k: number) => `${name}${Math.floor(own(k, 7) * VARIANTS[name])}`;
let serial = 0;
/** a strike in the tray. `n`: any number that differs from strike to strike */
export function strike(hit: Hit, n = serial++): Voice[] {
  // 1.2 m/s, a medal that fell straight from the outlet, is full level
  const force = Math.min(1.15, (hit.speed / 1.2) ** 0.7);
  const pan = Math.max(-0.4, Math.min(0.4, (hit.x / 190) * 0.3));
  // the same place never sounds quite the same twice; a slower contact is also a longer, duller one
  const rate = (0.94 + 0.12 * own(n, 3)) * (0.9 + 0.1 * Math.min(1, force) ** 0.2);
  const out: Voice[] = [];
  if (hit.on === 'medal') out.push({ sound: pick('medal', n), when: 0, gain: LEVEL.medal * force, rate, pan });
  else if (hit.on === 'wall') out.push({ sound: pick('wall', n), when: 0, gain: LEVEL.wall * force, rate, pan });
  else {
    out.push({ sound: pick('pan', n), when: 0, gain: LEVEL.pan * force * (1 - 0.6 * hit.flat), rate, pan });
    if (hit.flat > 0.25) out.push({ sound: pick('flat', n), when: 0, gain: LEVEL.pan * force * hit.flat, rate, pan });
  }
  // struck askew it bends most; square on its edge or its face, less
  const askew = 0.35 + 0.65 * 2 * hit.flat * Math.sqrt(Math.max(0, 1 - hit.flat ** 2));
  const ring = LEVEL.ring * force * askew * (hit.on === 'medal' ? 1 : 0.7);
  if (ring > 0.0015) out.push({ sound: `ring${hit.id % VARIANTS.ring}`, when: 0, gain: ring, rate: 0.985 + 0.03 * own(hit.id, 5), pan, ring: hit.id });
  return out;
}

/**
 * The hopper pays `n` medals, one every `ms`, the first in the tray HOPPER_START_MS after the motor starts.
 * Heard through the outlet and the door: motor, medals turned over in the bucket, each medal snapping past the counter and
 * down the plate to the outlet.
 */
export function payout(n: number, ms: number): Voice[] {
  const first = HOPPER_START_MS / 1000 - DROP;
  const step = ms / 1000;
  const run = first + DROP + (n - 1) * step + RUN_ON;
  const k0 = serial++;
  const out: Voice[] = [
    { sound: pick('eject', k0), when: 0, gain: 1.2 * LEVEL.eject, rate: 0.8 }, // the motor takes up its slack
    { sound: 'motor', when: 0, gain: LEVEL.motor, loop: run, from: own(k0, 1) },
    { sound: 'stir', when: 0.02, gain: LEVEL.stir, loop: run - 0.02, from: own(k0, 2) },
  ];
  for (let i = 0; i < n; i++) {
    const k = serial++;
    const at = first + i * step;
    out.push({ sound: pick('eject', k), when: at, gain: LEVEL.eject * (0.75 + 0.5 * own(k, 1)), rate: 0.95 + 0.1 * own(k, 2) });
    out.push({ sound: pick('chute', k), when: at + 0.028 + 0.012 * own(k, 3), gain: LEVEL.chute * (0.6 + 0.8 * own(k, 4)), rate: 0.94 + 0.12 * own(k, 5) });
  }
  return out;
}

/** the lending unit, to the right: `n` medals, one every `ms` from `delay` s on, each `slide` s down the open plastic chute */
export function lending(n: number, ms: number, delay: number, slide: number, start: number): Voice[] {
  const pan = 0.4;
  const from = Math.max(0, delay - start);
  const run = delay - from + ((n - 1) * ms) / 1000 + RUN_ON;
  const k0 = serial++;
  const out: Voice[] = [
    { sound: 'motor', when: from, gain: LEVEL.motor * 1.2, loop: run, from: own(k0, 1), rate: 0.89, pan },
    { sound: 'stir', when: from + 0.02, gain: 0.8 * LEVEL.stir, loop: run - 0.02, from: own(k0, 2), rate: 0.97, pan },
    { sound: 'slide', when: delay, gain: LEVEL.slide, loop: ((n - 1) * ms) / 1000 + slide, from: own(k0, 3), pan },
  ];
  for (let i = 0; i < n; i++) {
    const k = serial++;
    const at = delay + (i * ms) / 1000;
    const g = 0.7 + 0.6 * own(k, 1);
    out.push({ sound: pick('eject', k), when: at, gain: LEVEL.eject * g, rate: 1 + 0.1 * own(k, 2), pan });
    // tips off the disc onto the floor, against the wall in the bend, over the joint
    for (const [t, s] of [[0.13, 0.3], [0.45, 0.22], [0.64, 0.26]]) out.push({ sound: pick('wall', k + 97 * t), when: at + slide * (t + 0.05 * own(k, 6)), gain: LEVEL.wall * s * g, rate: 0.95 + 0.12 * own(k, 5 + t), pan: pan - 0.08 * t });
  }
  return out;
}

/** `n` medals into the slot, right of the deck's middle */
export const inserting = (n: number, ms: number): Voice[] =>
  Array.from({ length: n }, (_, i) => {
    const k = serial++;
    return { sound: pick('slot', k), when: (i * ms) / 1000, gain: LEVEL.slot * (0.8 + 0.4 * own(k, 1)), rate: 0.96 + 0.08 * own(k, 2), pan: 0.2 };
  });

/** a double handful out of the tray and into the box: a dense clatter that swells and thins out */
export const scooping = (n: number): Voice[] =>
  Array.from({ length: Math.min(60, n) }, (_, i) => {
    const k = serial++;
    const lift = i % 3 < 2;
    const u = own(k, 1);
    return { sound: pick('medal', k), when: lift ? 0.3 * u : 0.42 + 0.3 * u * u, gain: LEVEL.medal * (0.08 + 0.22 * own(k, 2) ** 2), rate: 0.92 + 0.16 * own(k, 3), pan: lift ? 0 : 0.3 };
  });
