import { describe, expect, test } from 'vitest';
import { type Foresight, PachiGame, TICKS } from '../src/engine/pachi/game.ts';
import { LONG, LOOKS, Omens, type Worth } from '../src/engine/pachi/omen.ts';
import { PachiShow } from '../src/engine/pachi/show.ts';
import { P1, P1_OMENS } from '../src/machines/p1.ts';
import { count } from '../tools/omens.ts';

const RAINBOW = LOOKS.indexOf('rainbow');
const MISSES: Worth[] = ['super', 'reach', 'none'];
const told: (Foresight | null)[] = [{ outcome: 'jackpot', sure: 'none' }, { outcome: 'miss', sure: 'super' }, { outcome: 'miss', sure: 'reach' }, { outcome: 'miss', sure: 'none' }, null];

describe('the look-ahead of a pachinko machine', () => {
  test('gives a loss every look and every warning a win can have, but the rainbow', () => {
    P1_OMENS.looks.win.forEach((w, look) => {
      const lost = MISSES.some((m) => P1_OMENS.looks[m][look] > 0);
      if (look === RAINBOW) expect(lost).toBe(false);
      else if (w > 0) expect(lost).toBe(true);
    });
    for (const m of MISSES) {
      expect(P1_OMENS.warned[m]).toBeGreaterThan(0);
      expect(P1_OMENS.whole[m]).toBeGreaterThan(0);
    }
    expect(P1_OMENS.whole.win).toBeLessThan(1);
  });
  test('uses as many numbers for one ball as for another', () => {
    const after = told.map((f) => {
      const o = new Omens(P1_OMENS, 9);
      o.hold(f);
      return o.save().rng;
    });
    for (const a of after) expect(a).toEqual(after[0]);
  });
  test('never lets a look fall back, and ends each warning with full ahead or a failure', () => {
    const o = new Omens(P1_OMENS, 3);
    let [last, warnings, n] = [0, 0, 0];
    for (let i = 0; i < 40000; i++) {
      // mostly balls worth nothing, as in play: a warning runs through those
      while (o.waiting.length < 1 + (i % 4)) o.hold(told[++n % 6 ? 3 : (n / 6) % 3]);
      const looks = o.waiting.map((w) => w.look);
      const omen = o.start(i % 3 ? 3000 : 22000);
      for (const c of omen.changes) {
        expect(c.from).toBe(looks[c.place]);
        expect(c.to).toBeGreaterThan(c.from);
      }
      expect(omen.changes.filter((c) => c.how === 'act').length).toBeLessThanOrEqual(1);
      // one step after another; a new one starts only where the last has ended
      if (last && last < 3) expect(omen.step).toBe(last + 1);
      if (omen.step) (last = omen.fails ? 0 : omen.step % 3), warnings++;
      else expect(last).toBe(0);
      if (omen.fails) expect(omen.step).toBe(3);
    }
    expect(warnings).toBeGreaterThan(500);
  });
  test('ends its pictures within the draw', () => {
    const o = new Omens(P1_OMENS, 4);
    const lengths = [...new Set([...P1.miss.flat(), ...P1.win].map((p) => p.seconds * 1000))];
    for (let i = 0; i < 40000; i++) {
      while (o.waiting.length < 4) o.hold(told[(i + o.waiting.length) % 3]);
      const ms = lengths[i % lengths.length], omen = o.start(ms);
      if (omen.step) expect(omen.at + LONG[omen.fails ? 1 : omen.step]).toBeLessThanOrEqual(ms + 500);
      for (const c of omen.changes) expect(c.at + (c.how === 'act' ? 860 : 480)).toBeLessThanOrEqual(ms + 500);
    }
  });
  test('says nothing in right-hand play, and forgets what it said when a win comes', () => {
    const g = new PachiGame({ ...P1, jackpot: 65536, entry: 65536 }, 1);
    const heard: (Foresight | null)[] = [];
    g.foretell = (f) => heard.push(f);
    g.enter('heso');
    expect(heard).toEqual([{ outcome: 'jackpot', sure: expect.any(String) }]);
    g.tick(61 * TICKS);
    expect(g.s.phase).toBe('opening');
    g.enter('heso');
    expect(heard[1]).toBeNull();
    const o = new Omens(P1_OMENS, 1);
    for (let i = 0; i < 4; i++) o.hold(told[0]);
    o.clear();
    for (let i = 0; i < 4; i++) expect(o.start(22000)).toMatchObject({ step: 0, changes: [] });
  });
  test('goes on from a saved state', () => {
    const a = new PachiShow(P1_OMENS, 5);
    for (let i = 0; i < 4; i++) a.hold(told[i]);
    const b = new PachiShow(P1_OMENS, 0, a.save());
    const draw = { special: 1, outcome: 'miss', rush: false, pattern: 'short', ticks: 5000 } as const;
    for (let i = 0; i < 4; i++) expect(b.start(draw)).toEqual(a.start(draw));
  });
  test('keeps what each look promises', () => {
    const r = count(400_000);
    const wins = (i: number) => r.looks[i][1] / r.looks[i][0];
    const often = (i: number) => r.n / r.looks[i][0];
    for (const [look, low, high] of [['blue', 0.01, 0.04], ['green', 0.045, 0.1], ['red', 0.5, 0.72], ['gold', 0.78, 0.97]] as const) {
      expect(wins(LOOKS.indexOf(look))).toBeGreaterThan(low);
      expect(wins(LOOKS.indexOf(look))).toBeLessThan(high);
    }
    expect(wins(RAINBOW)).toBe(1);
    expect(often(LOOKS.indexOf('red'))).toBeGreaterThan(220);
    expect(often(LOOKS.indexOf('red'))).toBeLessThan(400);
    // full ahead: about one in four wins; a failed warning still wins now and then
    expect(r.steps[3][1] / r.steps[3][0]).toBeGreaterThan(0.17);
    expect(r.steps[3][1] / r.steps[3][0]).toBeLessThan(0.35);
    expect(r.steps[4][1]).toBeGreaterThan(0);
  });
});
