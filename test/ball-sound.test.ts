import { describe, expect, it } from 'vitest';
import type { Touch } from '../src/engine/pachi/physics.ts';
import { ballBank, boardStrike, counted, grab, leaves, press, shot, trayStrike } from '../src/front/pachi/ball-sound.ts';

const bank = new Map([...ballBank(24000)].filter((s) => s !== null));

describe('the sounds of balls', () => {
  it('has every sound that is asked for', () => {
    const asked = [
      ...(['nail', 'wall', 'wheel', 'ball', 'pane'] as Touch[]).flatMap((what) => Array.from({ length: 200 }, (_, i) => boardStrike(what, 200 + i * 10, i - 100, i, i % 2 > 0)).flat()),
      ...Array.from({ length: 200 }, (_, i) => [...shot(2400 + i * 6), ...leaves(i, i % 2 > 0), ...trayStrike(i % 2 ? 'pan' : 'ball', i * 8, i), ...counted()]).flat(),
      ...grab(60),
      ...(['key', 'push', 'latch'] as const).flatMap((k) => [...press(k), ...(k === 'latch' ? [] : press(k, false))]),
    ];
    expect([...new Set(asked.map((v) => v.sound))].filter((s) => !bank.has(s))).toEqual([]);
    for (const v of asked) expect(Math.abs(v.pan ?? 0)).toBeLessThanOrEqual(0.4);
  });
  it('is computed the same every time, without a click at the end', () => {
    const again = new Map([...ballBank(24000)].filter((s) => s !== null));
    for (const [name, d] of bank) {
      expect(again.get(name)).toEqual(d);
      expect(Math.abs(d[d.length - 1])).toBeLessThan(1e-3);
      expect(d.every(Number.isFinite)).toBe(true);
    }
  });
  it('a nail keeps its voice, a harder strike is louder, and sliding on the rail is silent', () => {
    const [a] = boardStrike('nail', 800, 50, 60, false), [b] = boardStrike('nail', 1600, 50, 60, false);
    expect([a.sound, a.rate]).toEqual([b.sound, b.rate]);
    expect(b.gain).toBeGreaterThan(a.gain);
    expect(boardStrike('rail', 900, 0, 0, false)).toEqual([]);
  });
});
