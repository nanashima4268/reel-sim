import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { AtController, playAt } from '../src/engine/at.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { Director, playShow, type ShowGame } from '../src/engine/show.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';

const cm = new CompiledMachine(makeM2Form(M2));
const tagOf = cm.spec.lottery.map((e) => e.tag);

function run(setting: number, seed: number, games: number, each?: (g: ShowGame, at: AtController, dir: Director, i: number) => void) {
  const m = new Machine(cm, setting, new Rng(seed));
  const at = new AtController(cm, setting, new Rng(seed ^ 0x2468ace0));
  const dir = new Director(M2_SHOW, setting, seed ^ 0x0f0f0f0f);
  const prng = new Rng(seed ^ 7);
  const h = createHash('sha256');
  const shows: string[] = [];
  for (let i = 0; i < games; i++) {
    const g = playShow(m, at, dir, tagOf, prng);
    h.update(`${g.result.stops}:${g.result.pay}:${g.events.map((e) => JSON.stringify(e)).join('/')};`);
    shows.push(JSON.stringify([g.lever, g.after, dir.stage]));
    each?.(g, at, dir, i);
  }
  return { hash: h.digest('hex'), shows };
}

describe('machine #2 presentation (Director)', () => {
  test('a 前兆 that has not shown itself keeps the scene of the normal stage before it', () => {
    let shown = 0;
    let begun = 0;
    let inner = 0;
    run(0, 11, 60_000, (_g, _at, dir) => {
      const s = dir.stage;
      if (s.kind === 'normal') shown = s.scene;
      else if (s.kind === 'pre' && (s.phase === 'pre' || s.phase === 'shot')) {
        expect(dir.scene).toBe(shown);
        begun++;
        inner += shown;
      } else shown = dir.scene;
    });
    // both scenes were met
    expect(inner).toBeGreaterThan(0);
    expect(begun).toBeGreaterThan(inner);
  });

  test('チャンスアップ come at most once a game in the 連続演出, count up to its end, and three are never lost', () => {
    let count = 0;
    let threes = 0;
    let before: Director['stage'] = { kind: 'normal', scene: 0 };
    run(5, 21, 60000, (g, _at, dir) => {
      const rush = before.kind === 'pre' && before.phase === 'rush';
      if (g.lever.up) expect(rush).toBe(true);
      if (before.kind === 'pre' && rush) count = before.ups + Number(g.lever.up);
      if (dir.stage.kind === 'pre' && dir.stage.phase === 'rush' && dir.stage.step > 1) expect(dir.stage.ups).toBe(count);
      if (rush && count === 3) {
        threes++;
        expect(g.after.outcomes.some((o) => o.kind === 'preWin')).toBe(true);
      }
      before = dir.stage;
    });
    expect(threes).toBeGreaterThan(3);
  });

  test('the pause before an add grows with it', () => {
    const seen = new Map<number, number[]>();
    run(5, 33, 60000, (g) => {
      for (const o of g.after.outcomes) if (o.kind === 'add') seen.set(o.games, [...(seen.get(o.games) ?? []), o.hold]);
    });
    const range = (from: number, to: number) => [...seen].filter(([n]) => n >= from && n <= to).flatMap(([, h]) => h);
    for (const [from, to, min, max] of [[10, 30, 400, 900], [50, 50, 900, 1500], [100, 200, 1500, 2200]]) {
      const holds = range(from, to);
      expect(holds.length).toBeGreaterThan(5);
      expect(Math.min(...holds)).toBeGreaterThanOrEqual(min);
      expect(Math.max(...holds)).toBeLessThanOrEqual(max);
    }
  });

  test('the presentation never changes the game: same stops, payouts and AT events as without it', () => {
    for (const [setting, seed] of [[0, 3], [5, 9]]) {
      const m = new Machine(cm, setting, new Rng(seed));
      const at = new AtController(cm, setting, new Rng(seed ^ 0x2468ace0));
      const prng = new Rng(seed ^ 7);
      const h = createHash('sha256');
      for (let i = 0; i < 20000; i++) {
        const g = playAt(m, at, 'nav', prng);
        h.update(`${g.result.stops}:${g.result.pay}:${g.events.map((e) => JSON.stringify(e)).join('/')};`);
      }
      expect(run(setting, seed, 20000).hash).toBe(h.digest('hex'));
    }
  }, 60_000);

  test('peek tells exactly what the AT layer will do and changes nothing', () => {
    const m = new Machine(cm, 4, new Rng(5));
    const at = new AtController(cm, 4, new Rng(6));
    const prng = new Rng(7);
    let checked = 0;
    for (let i = 0; i < 30000; i++) {
      const b = m.begin();
      const peek = at.peek(b.entry, b.mode);
      const nav = at.nav(b.entry, b.mode);
      const order = nav ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]][nav[0]] : [0, 1, 2];
      for (const r of order) m.stopReel(r, prng.int(21));
      const ev = at.after(m.finish());
      const lim = (e: { type: string; reason?: string }) => !(e.type === 'zoneEnd' && e.reason === 'limit') && e.type !== 'atEnd';
      if (!ev.some((e) => e.type === 'zoneEnd' && e.reason === 'limit')) expect(peek).toEqual(ev);
      else expect(peek.filter(lim).length).toBeLessThanOrEqual(ev.filter(lim).length);
      checked++;
    }
    expect(checked).toBe(30000);
  }, 60_000);

  test('same seed, same presentation', () => {
    expect(run(2, 21, 5000).shows).toEqual(run(2, 21, 5000).shows);
  }, 60_000);

  test('the flash marks exactly the games of a strong role; 前兆 and outcomes follow the AT layer', () => {
    const issues: string[] = [];
    let fakes = 0;
    let reals = 0;
    run(3, 11, 80000, (g, at, dir, i) => {
      const flash = ['scherry', 'schance', 'ccherry'].includes(g.tag ?? '');
      if (g.result.mode === 'normal' && g.lever.flash !== flash) issues.push(`flash ${i}`);
      if (g.nav && g.stateBefore !== 'at') issues.push(`nav outside AT ${i}`);
      if (g.lever.fx === 'pick5' && !dir.lastLever?.hit) issues.push(`rainbow without a win ${i}`);
      for (const o of g.after.outcomes) {
        if (o.kind === 'preWin') reals++;
        if (o.kind === 'preFail') fakes++;
        if (o.kind === 'preWin' && !g.events.some((e) => e.type === 'czStart' || e.type === 'atStart')) issues.push(`preWin without a start ${i}`);
      }
      if (at.state === 'pre' && dir.stage.kind !== 'pre') issues.push(`real 前兆 not shown ${i}`);
      if (dir.stage.kind === 'pre' && dir.stage.total > 12 && !dir.realPre) issues.push(`long fake ${i}`);
    });
    expect(issues).toEqual([]);
    expect(reals).toBeGreaterThan(100);
    expect(fakes).toBeGreaterThan(100);
  }, 60_000);
});
