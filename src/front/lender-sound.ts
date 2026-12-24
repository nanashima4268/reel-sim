/**
 * What the lending unit's note reader and card slot sound like, computed as medal-sound.ts does: motors by their lines and
 * the grit of their gears, paper by its crackle. Times, pitches and balances follow recordings of note readers at work
 * (docs/research/hall.md). Pure; audio.ts plays it.
 */
import { body, CONTACT, normal, random, type Rng, Take, type Voice } from './medal-sound.ts';

/** ms from the note at the slot: the rollers take it, let go, a second drive stacks it, and its value is counted */
export const NOTE = { feed: 300, fed: 980, stack: 1230, stacked: 1460, end: 1600 } as const;
/** ms from the key to the card held out, and until it is taken (仮値) */
export const CARD = { out: 420, taken: 1780, end: 2200 } as const;

const LEVEL = { offer: 0.2, feed: 0.2, stack: 0.42, clack: 0.3, card: 0.17, tick: 0.16, flick: 0.14 };
const TAU = 2 * Math.PI;

/** gear teeth: many short knocks in the plastic of the frame */
const GEARS = body(1301, 46, 420, 5200, (hz) => 0.016 * (hz / 800) ** -0.3, 2300, 1.3);
/** what paper excites as it buckles or drags over a rib */
const PAPER = body(1327, 90, 1800, 15000, () => 0.004, 8200, 1.5, 0.003);
const FRAME = body(1361, 60, 500, 13000, (hz) => 0.03 * (hz / 900) ** -0.45, 4200, 1.9);

/** a motor for `seconds`: [Hz, level] lines, unsteady at `beat` Hz as it turns, spinning up and braking within a moment */
function motor(t: Take, r: Rng, seconds: number, lines: [number, number][], beat: number, uneven: number) {
  const { data, rate } = t;
  const n = Math.min(data.length, Math.round(seconds * rate));
  const phase = lines.map(() => TAU * r());
  const turn = TAU * r();
  let wander = 0;
  for (let i = 0; i < n; i++) {
    const s = i / rate;
    const speed = 1 - 0.45 * Math.exp(-s / 0.012) - 0.5 * Math.max(0, 1 - (seconds - s) / 0.02);
    wander += 0.002 * (normal(r) - wander);
    const level = Math.min(1, s / 0.015, (seconds - s) / 0.022) * (1 + uneven * Math.sin(TAU * beat * s + turn));
    let v = 0;
    for (let k = 0; k < lines.length; k++) {
      phase[k] += (TAU * lines[k][0] * speed * (1 + 0.3 * wander)) / rate;
      v += lines[k][1] * Math.sin(phase[k]);
    }
    data[i] += v * level;
  }
}
/** knocks at random, `per` a second */
function grit(t: Take, r: Rng, from: number, to: number, per: number, of: typeof GEARS, gain: number, tau: number, swell = (_: number) => 1) {
  for (let when = from; when < to; when += -Math.log(1 - r()) / per) t.modes(of(r), when, gain * Math.min(2.2, Math.abs(normal(r))) * swell(when), tau);
}
/** paper gives way in jumps of every size, few large ones */
function crackle(t: Take, r: Rng, from: number, to: number, per: number, gain: number) {
  for (let when = from; when < to; when += -Math.log(1 - r()) / per) t.modes(PAPER(r), when, gain * Math.min(1, 0.12 * (1 - r()) ** -0.75), CONTACT.steel);
}

export function* lenderBank(rate: number): Generator<[string, Float32Array] | null> {
  {
    // the edge of the note finds the slot and pushes in
    const t = new Take(rate, 0.4);
    const r = random(1401);
    crackle(t, r, 0.02, 0.34, 130, 0.7);
    yield ['offer', t.done(0.1)];
  }
  {
    const t = new Take(rate, 0.72);
    const r = random(1402);
    motor(t, r, 0.68, [[762, 0.5], [788, 0.34], [738, 0.2], [483, 0.22], [545, 0.16], [1450, 0.12], [2000, 0.16], [2227, 0.12], [2910, 0.12], [4280, 0.05]], 8.5, 0.22);
    grit(t, r, 0.004, 0.66, 420, GEARS, 0.75, CONTACT.plastic);
    yield null;
    // the paper hisses between rollers and guides
    grit(t, r, 0.02, 0.6, 420, PAPER, 0.5, CONTACT.steel);
    yield ['feed', t.done(0.5)];
  }
  {
    // its last edge springs free of the lip
    const t = new Take(rate, 0.09);
    const r = random(1403);
    t.modes(FRAME(r), 0, 0.4, CONTACT.plastic);
    crackle(t, r, 0, 0.05, 260, 0.9);
    yield ['flick', t.done(0.12)];
  }
  {
    const t = new Take(rate, 0.27);
    const r = random(1404);
    motor(t, r, 0.23, [[768, 1], [548, 0.42], [1096, 0.3], [1312, 0.27], [1860, 0.22], [2297, 0.25], [2845, 0.22], [3173, 0.24], [4594, 0.06], [6562, 0.05]], 17, 0.08);
    grit(t, r, 0, 0.21, 380, GEARS, 0.6, CONTACT.plastic);
    yield ['stack', t.done(0.35)];
  }
  for (let i = 0; i < 2; i++) {
    // the plate of the stacker lets go and lands, then settles
    const t = new Take(rate, 0.12);
    const r = random(1410 + i);
    t.click(0, 0.5, CONTACT.steel);
    t.modes(FRAME(r), 0, 0.8, CONTACT.steel);
    t.modes(FRAME(r), 0.011 + 0.006 * r(), 0.35, CONTACT.plastic);
    t.modes(GEARS(r), 0.03 + 0.01 * r(), 0.3, CONTACT.face);
    yield [`clack${i}`, t.done()];
  }
  {
    const t = new Take(rate, 0.44);
    const r = random(1420);
    motor(t, r, 0.4, [[610, 0.5], [1220, 0.24], [1830, 0.18], [2440, 0.1], [3050, 0.08]], 11, 0.15);
    grit(t, r, 0.004, 0.38, 340, GEARS, 0.6, CONTACT.plastic);
    yield ['card', t.done(0.4)];
  }
}

/** a note is drawn in, read and stacked */
export function noteIn(pan: number): Voice[] {
  const at = (ms: number) => ms / 1000;
  return [
    { sound: 'offer', when: 0.02, gain: LEVEL.offer, pan },
    { sound: 'clack1', when: at(NOTE.feed), gain: 0.3 * LEVEL.clack, pan }, // the roller drops onto it
    { sound: 'feed', when: at(NOTE.feed), gain: LEVEL.feed, pan },
    { sound: 'flick', when: at(NOTE.feed + 500), gain: LEVEL.flick, pan },
    { sound: 'stack', when: at(NOTE.stack), gain: LEVEL.stack, pan },
    { sound: 'clack0', when: at(NOTE.stacked + 20), gain: LEVEL.clack, pan },
  ];
}
/** the card is pushed out and held; then a hand takes it */
export const cardOut = (pan: number): Voice[] => [
  { sound: 'card', when: 0, gain: LEVEL.card, pan },
  { sound: 'clack1', when: CARD.out / 1000, gain: LEVEL.tick, rate: 1.15, pan },
  { sound: 'flick', when: CARD.taken / 1000, gain: 0.7 * LEVEL.flick, rate: 0.85, pan },
];
