import { describe, expect, it } from 'vitest';
import { TICKS } from '../src/engine/pachi/game.ts';
import { Purse, PURSE } from '../src/engine/pachi/purse.ts';
import { strength, Table, TURN } from '../src/engine/pachi/table.ts';
import { TRAY_STEP, TrayBalls } from '../src/front/pachi/tray-balls.ts';
import { P1 } from '../src/machines/p1.ts';
import { p1Board } from '../src/machines/p1-board.ts';

const make = (state?: ReturnType<Table['save']>) => {
  const t = new Table(p1Board(), P1, 11, 0.006, undefined, state);
  t.purse ??= new Purse();
  return t;
};
/** the trays follow what the engine tells, as on the page */
function follow(table: Table, trays: TrayBalls, seconds: number) {
  for (let i = 0; i < seconds * 60; i++) {
    for (let k = 0; k < TICKS / 60; k++) for (const e of table.step()) {
      if (e.t === 'shot') trays.take();
      if (e.t === 'drained') trays.drain();
      if (e.t !== 'drop') continue;
      if (e.way === 'purge') trays.take();
      trays.drop(e.to === 'upper' ? 0 : 1);
    }
    trays.advance(1000 / 60);
  }
}

describe("the player's balls", () => {
  it('lends 125 for 500 yen, one lot at a time, and shoots nothing before balls have come', () => {
    const t = make();
    t.power = strength(52);
    for (let i = 0; i < 2 * TICKS; i++) t.step();
    expect(t.game.s.shot).toBe(0);
    const p = t.purse!;
    expect(p.lend()).toBe(false);
    p.s.card = 1000;
    expect(p.lend()).toBe(true);
    expect(p.lend()).toBe(false);
    expect(p.eject()).toBe(null);
    t.power = 0;
    for (let i = 0; i < 12 * TICKS; i++) t.step();
    expect([p.s.upper, p.s.lower, p.s.due, p.s.card]).toEqual([125, 0, 0, 500]);
    expect(p.eject()).toBe(500);
  });

  it('never makes or loses a ball', { timeout: 20000 }, () => {
    const t = make();
    const p = t.purse!;
    p.s.card = 100000;
    let lent = 0;
    t.power = strength(52);
    for (let i = 0; i < 240 * TICKS; i++) {
      if (p.s.upper < 5 && p.lend()) lent += PURSE.lend;
      if (i === 60 * TICKS) p.owe(500), (lent += 500);
      if (i % (50 * TICKS) === 0) p.scoop();
      p.s.drain = i > 200 * TICKS;
      p.s.purge = i > 90 * TICKS && i < 95 * TICKS;
      t.step();
    }
    const { shot, paid } = t.game.s;
    expect(shot).toBeGreaterThan(300);
    expect(p.s.counted).toBeGreaterThan(0);
    expect(p.s.upper + p.s.lower + p.s.due + p.s.counted).toBe(lent + paid - shot);
  });

  it('stops paying and shooting while the lower tray is full', () => {
    const t = make();
    const p = t.purse!;
    p.owe(PURSE.upper + PURSE.lower + 50);
    for (let i = 0; i < 60 * TICKS; i++) t.step();
    expect([p.s.upper, p.s.lower, p.s.due, p.s.full]).toEqual([PURSE.upper, PURSE.lower, 50, true]);
    t.power = 3000;
    for (let i = 0; i < 2 * TICKS; i++) t.step();
    expect(t.game.s.shot).toBe(0);
    p.s.drain = true;
    for (let i = 0; i < 20 * TICKS; i++) t.step();
    expect(p.s.full).toBe(false);
    expect(t.game.s.shot).toBeGreaterThan(10);
  });

  it('goes on the same from a save', () => {
    const a = make();
    a.purse!.s.card = 500;
    a.purse!.lend();
    a.power = 3000;
    for (let i = 0; i < 7 * TICKS; i++) a.step();
    const b = make(JSON.parse(JSON.stringify(a.save())));
    b.power = 3000;
    for (let i = 0; i < 20 * TICKS; i++) (a.step(), b.step());
    expect(b.save()).toEqual(a.save());
  });

  it('gives the handle no shot at its rest, both ways round the board on its turn', () => {
    expect(strength(0)).toBe(0);
    expect(strength(TURN)).toBeCloseTo(3700);
  });
});

describe('the balls in the trays', () => {
  it('follow the count, and neither sink nor get out', () => {
    const t = make();
    const p = t.purse!;
    const trays = new TrayBalls();
    p.s.upper = PURSE.upper - 40;
    trays.set(p.s.upper, 0);
    p.owe(120);
    t.power = strength(52);
    follow(t, trays, 15);
    expect(p.s.lower).toBeGreaterThan(30);
    expect([trays.count(0), trays.count(1)]).toEqual([p.s.upper, p.s.lower]);
    trays.settle(3);
    const { overlap, out } = trays.faults();
    expect(overlap).toBeLessThan(0.6);
    expect(out).toBeLessThan(0.1);
  }, 20000);

  it('have one ready for every shot, down to the last few', () => {
    const trays = new TrayBalls();
    trays.set(90, 0);
    trays.settle();
    let late = 0;
    for (let left = 90; left > 8; left--) {
      trays.take();
      for (let k = 0; k < 0.6 / TRAY_STEP; k++) trays.step();
      if (trays.n > left - 1) late++;
    }
    expect(late).toBeLessThan(5);
  }, 20000);

  it('all fall through the open drain and lie still when it is shut', () => {
    const trays = new TrayBalls();
    trays.set(PURSE.upper, PURSE.lower);
    trays.settle();
    expect([trays.count(0), trays.count(1), trays.awake]).toEqual([PURSE.upper, PURSE.lower, 0]);
    trays.slide(true);
    for (let k = 0; k < PURSE.lower * 14 + 1000; k++) {
      if (k % 14 === 0 && k / 14 < PURSE.lower) trays.drain();
      trays.step();
    }
    expect(trays.n).toBe(PURSE.upper);
    expect([trays.count(0), trays.count(1)]).toEqual([PURSE.upper, 0]);
  }, 20000);
});
