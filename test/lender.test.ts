import { expect, test } from 'vitest';
import { cardOut, lenderBank, NOTE, noteIn } from '../src/front/lender-sound.ts';

const RATE = 48000;
const bank = new Map([...lenderBank(RATE)].filter((s) => s !== null));
const rms = (d: Float32Array) => Math.sqrt(d.reduce((a, v) => a + v * v, 0) / d.length);

test('every sound of the note and the card exists and ends in silence', () => {
  for (const { sound, gain } of [...noteIn(0.4), ...cardOut(0.4)]) {
    const d = bank.get(sound)!;
    expect(d, sound).toBeDefined();
    expect(gain).toBeGreaterThan(0);
    expect(d.every(Number.isFinite)).toBe(true);
    expect(Math.abs(d.at(-1)!)).toBeLessThan(1e-3);
  }
});

test('the drives run as long as the note moves, and the second is the louder, as recorded', () => {
  const list = noteIn(0);
  const voice = (name: string) => list.find((v) => v.sound === name)!;
  expect(voice('feed').when * 1000).toBe(NOTE.feed);
  expect((bank.get('feed')!.length / RATE) * 1000).toBeGreaterThan(NOTE.fed - NOTE.feed);
  expect(voice('stack').when * 1000).toBe(NOTE.stack);
  expect(NOTE.end).toBeGreaterThan(NOTE.stacked);
  const level = (name: string, s: number) => voice(name).gain * rms(bank.get(name)!.slice(0, s * RATE));
  const louder = 20 * Math.log10(level('stack', 0.22) / level('feed', 0.66));
  expect(louder).toBeGreaterThan(4);
  expect(louder).toBeLessThan(11);
});
