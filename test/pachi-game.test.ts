import { describe, expect, it } from 'vitest';
import { type GameEvent, PachiGame, TICKS } from '../src/engine/pachi/game.ts';
import { TUNING } from '../src/engine/pachi/physics.ts';
import { checkPachi } from '../src/engine/pachi/rules.ts';
import { Table } from '../src/engine/pachi/table.ts';
import { P1 } from '../src/machines/p1.ts';
import { p1Board } from '../src/machines/p1-board.ts';

/** run until the wanted event, feeding the open big mouth and V; returns all events */
function until(g: PachiGame, stop: (e: GameEvent) => boolean, feed = true, limit = 600): GameEvent[] {
  const all: GameEvent[] = [];
  for (let i = 0; i < limit * 10; i++) {
    const got = g.tick(TICKS / 10);
    if (feed && i % 6 === 0) for (const d of ['big', 'v'] as const) if (g.isOpen(d)) got.push(...g.enter(d));
    all.push(...got);
    if (got.some(stop)) return all;
  }
  throw new Error('never came');
}
const sure = { ...P1, jackpot: 65536 };
const pays = (es: GameEvent[]) => es.reduce((a, e) => a + (e.t === 'pay' ? e.balls : 0), 0);

describe('draws of a pachinko machine', () => {
  it('keeps the rules that its numbers alone decide', () => {
    expect(checkPachi(P1, p1Board(), TUNING.gap)).toEqual([]);
  });

  it('holds four balls and no more, and pays for each', () => {
    const g = new PachiGame({ ...P1, jackpot: 0 }, 1);
    const es = Array.from({ length: 7 }, () => g.enter('heso')).flat();
    expect(g.s.held[0].length).toBe(4); // and one in the running draw
    expect(pays(es)).toBe(7 * P1.prize.heso);
  });

  it('draws the jackpot at 1/199.8 and the small win only on draw 2', () => {
    const g = new PachiGame(P1, 1);
    const n = { 1: { jackpot: 0, small: 0, miss: 0 }, 2: { jackpot: 0, small: 0, miss: 0 } };
    for (let win = 0; win < 65536; win++) for (const s of [1, 2] as const) n[s][g.judge(s, { win, kind: 0, pattern: 0 })]++;
    expect(n[1]).toEqual({ jackpot: 328, small: 0, miss: 65208 });
    expect(n[2]).toEqual({ jackpot: 328, small: 860, miss: 64348 });
  });

  it('a first win pays 3 rounds of 10 balls, and leads on only when drawn so', () => {
    for (const entry of [0, 65536]) {
      const g = new PachiGame({ ...sure, entry }, 1);
      g.enter('heso');
      const es = until(g, (e) => e.t === 'end');
      expect(es.filter((e) => e.t === 'round').length).toBe(3);
      expect(pays(es)).toBe(3 * 10 * 15);
      expect(g.s.saving).toBe(entry ? P1.saving : 0);
    }
  });

  it('a small win becomes a jackpot only through V', () => {
    for (const feed of [true, false]) {
      const g = new PachiGame({ ...P1, jackpot: 0, small: 65536 }, 1);
      g.enter('den');
      const es = until(g, (e) => (feed ? e.t === 'end' : e.t === 'close'), feed);
      if (!feed) for (let i = 0; i < 100; i++) es.push(...g.tick(TICKS / 10));
      expect(es.filter((e) => e.t === 'round').length).toBe(feed ? 10 : 0);
      expect(g.s.saving).toBe(feed ? P1.saving : 0);
    }
  });

  it('the time-saving state ends after its draws', () => {
    const g = new PachiGame({ ...P1, jackpot: 0, small: 0 }, 1);
    g.s.saving = 5;
    let draws = 0;
    for (let i = 0; i < 200 && g.s.saving; i++) {
      if (!g.s.held[1].length) g.enter('den');
      draws += g.tick(TICKS / 2).filter((e) => e.t === 'stop').length;
    }
    expect(draws).toBe(5);
  });

  it('a big mouth nobody shoots at closes after its time', () => {
    const g = new PachiGame(sure, 1);
    g.enter('heso');
    until(g, (e) => e.t === 'open' && e.door === 'big', false);
    let t = 0;
    while (g.isOpen('big')) t += g.tick(1).length + 1;
    expect(t / TICKS).toBeCloseTo(P1.roundTime, 1);
  });
});

describe('a table in play', () => {
  const make = (state?: ReturnType<Table['save']>) => new Table(p1Board(), P1, 11, 0.006, undefined, state);

  it('goes on the same from a save, even with balls in the air and through JSON', () => {
    const a = make();
    a.power = 3000;
    a.game.s.saving = 10; // so that doors move too
    for (let i = 0; i < 40000; i++) a.step();
    const b = make(JSON.parse(JSON.stringify(a.save())));
    b.power = 3000;
    expect(b.world.balls.length).toBeGreaterThan(0);
    for (let i = 0; i < 40000; i++) expect(b.step().map((e) => e.t)).toEqual(a.step().map((e) => e.t));
    expect(b.save()).toEqual(a.save());
  });

  it('shoots one ball every 0.6 s and never more', () => {
    const t = make();
    t.power = 3000;
    let n = 0;
    for (let i = 0; i < 60 * TICKS; i++) n += t.step().filter((e) => e.t === 'shot').length;
    expect(n).toBe(100);
  });
});
