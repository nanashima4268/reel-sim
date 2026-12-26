import { describe, expect, test } from 'vitest';
import { type Draw, TICKS } from '../src/engine/pachi/game.ts';
import { FIGURES, PachiShow } from '../src/engine/pachi/show.ts';
import { P1, P1_OMENS } from '../src/machines/p1.ts';

const draw = (outcome: Draw['outcome'], pattern: string, seconds: number): Draw => ({ special: 1, outcome, rush: false, pattern, ticks: seconds * TICKS });

describe('the figures of a pachinko machine', () => {
  test('a win and a loss look the same until the last figure stops', () => {
    for (let seed = 1; seed <= 300; seed++) for (const p of [...P1.win, ...P1.savingWin]) {
      const win = new PachiShow(P1_OMENS, seed).start(draw('jackpot', p.id, p.seconds));
      const loss = new PachiShow(P1_OMENS, seed).start(draw('miss', p.id, p.seconds));
      expect(loss.stops).toEqual(win.stops);
      expect([loss.figures[0], loss.figures[2], loss.reach]).toEqual([win.figures[0], win.figures[2], win.reach]);
      expect(new Set(win.figures).size).toBe(1);
      expect(loss.figures[1]).not.toBe(loss.figures[0]);
      expect(Math.max(...win.stops)).toBe(win.stops[1]);
    }
  });
  test('every length a win can have, a loss can have too', () => {
    const lengths = (list: { id: string; seconds: number }[]) => list.map((p) => `${p.id} ${p.seconds}`);
    for (const miss of P1.miss) expect(lengths(miss)).toEqual(expect.arrayContaining(lengths(P1.win)));
    expect(lengths(P1.savingMiss)).toEqual(expect.arrayContaining(lengths(P1.savingWin)));
  });
  test('an ordinary loss never shows two equal outer figures, and rests before its end', () => {
    const show = new PachiShow(P1_OMENS, 7);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const p = P1.miss[i % 4][0];
      const s = show.start(draw('miss', p.id, p.seconds));
      expect(s.figures[0]).not.toBe(s.figures[2]);
      for (const f of s.figures) (expect(f).toBeGreaterThanOrEqual(1), expect(f).toBeLessThanOrEqual(FIGURES), seen.add(f));
      for (const t of s.stops) (expect(t).toBeGreaterThan(0), expect(t).toBeLessThan(s.ms));
    }
    expect(seen.size).toBe(FIGURES);
  });
  test('goes on from a saved state', () => {
    const a = new PachiShow(P1_OMENS, 5);
    a.start(draw('miss', 'short', 2.5));
    const b = new PachiShow(P1_OMENS, 0, a.save());
    expect(b.start(draw('miss', 'mid', 5))).toEqual(a.start(draw('miss', 'mid', 5)));
  });
});
