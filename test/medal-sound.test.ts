import { expect, test } from 'vitest';
import { HOPPER_START_MS, inserting, lending, medalBank, payout, recess, scooping, strike, type Hit, type Voice } from '../src/front/medal-sound.ts';
import { RING } from '../src/front/mint.ts';

const RATE = 48000;
const bank = new Map([...medalBank(RATE)].filter((s) => s !== null));
/** energy of `d` near `hz` */
const at = (d: Float32Array, hz: number) => {
  let re = 0, im = 0;
  for (let i = 0; i < d.length; i++) (re += d[i] * Math.cos((2 * Math.PI * hz * i) / RATE)), (im += d[i] * Math.sin((2 * Math.PI * hz * i) / RATE));
  return Math.hypot(re, im);
};
const hit = (o: Partial<Hit>): Hit => ({ id: 3, on: 'pan', speed: 1, flat: 0.5, x: 0, at: 0, ...o });
const loudness = (v: Voice[]) => v.reduce((a, { gain }) => a + gain, 0);

test('every sound that is asked for exists, is finite and ends in silence unless it loops', () => {
  const lists = [payout(15, 95), lending(46, 100, 0.25, 0.4, 0.25), inserting(9, 70), scooping(96)];
  for (let i = 0; i < 300; i++) lists.push(strike(hit({ id: i, on: (['pan', 'wall', 'medal'] as const)[i % 3], speed: 0.06 + (i % 20) / 10, flat: (i % 11) / 10 }), i));
  for (const { sound, gain, when } of lists.flat()) {
    expect(bank.has(sound), sound).toBe(true);
    expect(gain).toBeGreaterThan(0);
    expect(when).toBeGreaterThanOrEqual(0);
  }
  for (const [name, d] of bank) {
    expect(d.every(Number.isFinite), name).toBe(true);
    if (!['stir', 'motor', 'slide'].includes(name)) expect(Math.abs(d.at(-1)!), name).toBeLessThan(1e-3);
  }
  expect(recess(RATE)[0]).not.toEqual(recess(RATE)[1]);
});

test('the sounds are the same every time they are computed', () => {
  expect([...medalBank(RATE)].find((s) => s?.[0] === 'medal4')![1]).toEqual(bank.get('medal4'));
});

test('a medal rings where recorded ones do, and long enough to be heard after the click', () => {
  const d = bank.get('ring0')!;
  const near = (hz: number) => Math.max(...Array.from({ length: 41 }, (_, i) => at(d, hz * (0.9 + i * 0.005))));
  expect(near(RING[0])).toBeGreaterThan(20 * near(5000));
  expect(near(RING[1])).toBeGreaterThan(5 * near(5000));
  const rms = (from: number) => Math.sqrt(d.slice(from * RATE, (from + 0.02) * RATE).reduce((a, v) => a + v * v, 0) / (0.02 * RATE));
  const drop = 20 * Math.log10(rms(0.01) / rms(0.11));
  expect(drop).toBeGreaterThan(8); // 60 dB in 0.33 to 0.45 s, measured on free medals
  expect(drop).toBeLessThan(22);
});

test('harder strikes are louder, plastic knocks lower than steel, and a face lower than an edge', () => {
  expect(loudness(strike(hit({ speed: 1 }), 5))).toBeGreaterThan(1.5 * loudness(strike(hit({ speed: 0.2 }), 5)));
  const low = (name: string) => at(bank.get(name)!, 0) && [400, 600, 900, 1300, 1900].reduce((a, f) => a + at(bank.get(name)!, f), 0) / [5000, 6500, 8000, 9500, 12500].reduce((a, f) => a + at(bank.get(name)!, f), 0);
  const mean = (kind: string) => { const n = [...bank.keys()].filter((k) => k.replace(/\d+$/, '') === kind); return n.reduce((a, k) => a + low(k), 0) / n.length; };
  expect(mean('pan')).toBeGreaterThan(2 * mean('medal'));
  expect(mean('flat')).toBeGreaterThan(mean('pan'));
});

test('the hopper turns from before the first medal until after the last, one push a medal', () => {
  const list = payout(13, 100);
  const motor = list.find((v) => v.sound === 'motor')!;
  const pushes = list.filter((v) => v.sound.startsWith('chute'));
  expect(pushes).toHaveLength(13);
  expect(pushes[0].when * 1000).toBeLessThan(HOPPER_START_MS);
  expect(motor.when).toBe(0);
  expect(motor.loop! * 1000).toBeCloseTo(HOPPER_START_MS + 1200 + 100);
});
