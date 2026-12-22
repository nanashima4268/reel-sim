import { describe, expect, it } from 'vitest';
import { areaBins, bestChain, CHAIN_GAMES, closeDay, count, CounterRecorder, emptyStore, fromHistory, KEEP_DAYS, odds, parseStore, type Signals, slumpLine } from '../src/front/counter-data.ts';
import { simulateDays } from '../src/front/counter-sim.ts';

const idle: Signals = { bet: 3, pay: 0, bonus: null, at: false };
const feed = (r: CounterRecorder, n: number, s: Signals = idle) => {
  for (let i = 0; i < n; i++) r.game(s);
};

describe('counter recorder', () => {
  it('counts a hit on the rising edge and resets the start count when it ends', () => {
    const r = new CounterRecorder();
    feed(r, 120);
    r.game({ bet: 3, pay: 0, bonus: 'BB', at: false }); // the game that lined up the bonus
    expect(r.today.hits).toHaveLength(1);
    expect(r.today.hits[0]).toMatchObject({ kind: 'BB', start: 121, total: 121, chain: 1 });
    expect(r.live?.kind).toBe('BB');
    feed(r, 20, { bet: 3, pay: 15, bonus: 'BB', at: false });
    r.game({ bet: 3, pay: 15, bonus: null, at: false }); // last bonus game
    expect(r.live).toBeNull();
    expect(r.today.hits[0].games).toBe(21);
    expect(r.today.hits[0].net).toBe(21 * 12);
    expect(r.today.start).toBe(0);
    feed(r, 5);
    expect(r.today.start).toBe(5);
    expect(r.today.games).toBe(121 + 21 + 5);
    expect(count(r.today, 'BB')).toBe(1);
    expect(count(r.today, 'RB')).toBe(0);
  });

  it('chains hits that come within the chain window', () => {
    const r = new CounterRecorder();
    const hit = (kind: 'BB' | 'RB') => {
      r.game({ bet: 3, pay: 0, bonus: kind, at: false });
      r.game({ bet: 3, pay: 15, bonus: null, at: false });
    };
    feed(r, 300);
    hit('BB');
    feed(r, CHAIN_GAMES - 1);
    hit('RB');
    feed(r, CHAIN_GAMES + 1);
    hit('BB');
    expect(r.today.hits.map((h) => h.chain)).toEqual([1, 2, 1]);
    expect(bestChain(r.today).chain).toBe(2);
  });

  it('tracks the AT signal the same way', () => {
    const r = new CounterRecorder();
    feed(r, 50);
    feed(r, 30, { bet: 3, pay: 4, bonus: null, at: true });
    feed(r, 2);
    expect(count(r.today, 'AT')).toBe(1);
    // the game that raised the signal counts toward the start, the one that dropped it toward the hit
    expect(r.today.hits[0]).toMatchObject({ kind: 'AT', start: 51, games: 30 });
    expect(r.today.start).toBe(1);
  });

  it('counts a bonus during ART apart from it, and goes back to the ART after it', () => {
    const r = new CounterRecorder();
    const art = (bonus: 'BB' | null, pay = 4): Signals => ({ bet: 3, pay, bonus, at: true });
    feed(r, 300);
    r.game({ bet: 3, pay: 0, bonus: 'BB', at: false });
    feed(r, 9, { bet: 3, pay: 9, bonus: 'BB', at: false });
    r.game({ ...art(null), pay: 9 }); // the bonus ends and brings ART
    feed(r, 40, art(null));
    r.game(art('BB', 0)); // lined up in ART
    expect(r.live).toMatchObject({ kind: 'BB', start: 41, inArt: true });
    feed(r, 10, art('BB', 9));
    r.game(art(null, 9));
    expect(r.live?.kind).toBe('AT');
    feed(r, 5, art(null));
    r.game(idle);
    expect(r.live).toBeNull();
    // [kind, start, chain, games, net]: the bonus's games and medals are its own, not the ART's too
    expect(r.today.hits.map((h) => [h.kind, h.start, h.chain, h.games, h.net])).toEqual([
      ['BB', 301, 1, 10, 60],
      ['AT', 0, 2, 47, 39],
      ['BB', 41, 3, 11, 66],
    ]);
    expect(r.today.start).toBe(0);
    expect(areaBins([r.today]).reduce((a, b) => a + b, 0)).toBe(2);
  });

  it('keeps the slump bounded and the diff extremes', () => {
    const r = new CounterRecorder();
    feed(r, 5000);
    expect(r.today.slump.length).toBeLessThanOrEqual(361);
    const line = slumpLine(r.today);
    expect(line[line.length - 1]).toEqual([5000, -15000]);
    expect(line.every(([g], i) => i === 0 || g > line[i - 1][0])).toBe(true);
    expect(r.today.min).toBe(-15000);
    expect(r.today.max).toBe(0);
  });
});

describe('counter store', () => {
  it('keeps the newest days and the best figures', () => {
    let s = emptyStore();
    for (let i = 0; i < KEEP_DAYS + 3; i++) {
      const r = new CounterRecorder();
      feed(r, 100 + i);
      r.game({ bet: 3, pay: 0, bonus: 'BB', at: false });
      feed(r, 10, { bet: 3, pay: 100, bonus: 'BB', at: false });
      r.game(idle);
      s = closeDay(s, r.today);
    }
    expect(s.days).toHaveLength(KEEP_DAYS);
    expect(s.days[0].games).toBe(100 + KEEP_DAYS + 2 + 12);
    expect(s.best.hits).toBe(1);
    expect(s.best.max).toBeGreaterThan(0);
    expect(closeDay(s, new CounterRecorder().today)).toBe(s);
    expect(parseStore(JSON.stringify(s))).toEqual(s);
    expect(parseStore('{broken')).toEqual(emptyStore());
  });

  it('never carries hidden information from the old history', () => {
    const days = fromHistory([{ machine: 'm1', games: 900, bb: 3, rb: 2, ats: 0, diff: 120, setting: 6, hidden: true, hall: 'event' } as never], 'm1');
    expect(days).toHaveLength(1);
    expect(count(days[0], 'BB')).toBe(3);
    expect(JSON.stringify(days)).not.toMatch(/setting|hidden|hall/);
  });

  it('formats odds and bins starts', () => {
    expect(odds(3412, 22)).toBe('1/155');
    expect(odds(100, 0)).toBe('1/-');
    const r = new CounterRecorder();
    feed(r, 1);
    r.game({ bet: 3, pay: 0, bonus: 'RB', at: false });
    r.game(idle);
    feed(r, 1499);
    r.game({ bet: 3, pay: 0, bonus: 'RB', at: false });
    expect(areaBins([r.today])).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0, 1]);
  });
});

describe('simulated sample days', () => {
  it('is reproducible and only records signals', () => {
    const a = simulateDays('m1', 3, 7, [800, 600]);
    const b = simulateDays('m1', 3, 7, [800, 600]);
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.store.days).toHaveLength(1);
    expect(a.today.games).toBe(600);
    expect(JSON.stringify(a)).not.toMatch(/setting|flag|pre/);
    const m2 = simulateDays('m2', 3, 7, [3000]);
    expect(m2.today.hits.every((h) => h.kind === 'AT')).toBe(true);
    const m3 = simulateDays('m3', 3, 7, [8000]);
    for (const kind of ['BB', 'RB', 'AT'] as const) expect(count(m3.today, kind)).toBeGreaterThan(0);
    // medals are counted once: all hits and the games between them make the day
    expect(m3.today.hits.reduce((n, h) => n + h.net, 0)).toBeGreaterThan(m3.today.diff);
    expect(JSON.stringify(m3)).not.toMatch(/setting|flag|pre|high/);
  });
});
