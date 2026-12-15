import { describe, expect, test } from 'vitest';
import { AtController } from '../src/engine/at.ts';
import { newStopState, ORDERS, pushStop } from '../src/engine/control.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { makeM2 } from '../src/machines/m2.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { M1_REVIEW, M2_REVIEW } from '../src/machines/review-options.ts';

describe('gameplay review', () => {
  test('a bonus never shows together with a win or a replay, and no replay is missed while one is held', () => {
    for (const spec of [makeM1(M1_PARAMS), ...M1_REVIEW.map(makeM1), ...M2_REVIEW.map(makeM2)]) {
      expect(staticChecks(spec, REG_6).filter((c) => !c.ok), spec.id).toEqual([]);
      const r = controlCheck(spec);
      expect([r.violations, r.together], spec.id).toEqual([0, 0]);
      // #2's in-bonus 1-medal role may be missed; replays and (#1) plums may not
      for (const c of r.capture) if (c.label.endsWith('リプレイ') || c.label === 'プラム' || c.label === 'ボーナス中小役') expect(c.rate, `${spec.id} ${c.label}`).toBe(c.label.startsWith('BIG') || c.label.startsWith('REG') || c.label.startsWith('ゼロ') ? 0 : 1);
    }
  }, 120_000);

  test('a リーチ目 without a win stops only while a bonus is won, whatever the order', () => {
    const cm = new CompiledMachine(makeM1(M1_REVIEW[0]));
    const n = cm.reels.n;
    const seen = (mask: number) => {
      let c = 0;
      for (const order of ORDERS)
        for (let i = 0; i < n ** 3; i++) {
          const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
          const st = newStopState();
          for (const r of order) pushStop(st, r, cm.control.decide(cm.plain(mask), st, r, press[r]));
          if (!cm.reels.completed(st.pos) && cm.control.isReach(st.pos)) c++;
        }
      return c;
    };
    expect(seen(0)).toBe(0);
    for (const e of cm.spec.lottery.keys()) if (!(cm.normal.masks[e] & cm.bonusMask)) expect(seen(cm.normal.masks[e]), String(e)).toBe(0);
    expect(seen(cm.bbMask)).toBeGreaterThan(0);
    expect(seen(cm.rbMask)).toBeGreaterThan(0);
  }, 60_000);

  test('without navigation, a game that does not stop the left reel first draws nothing', () => {
    const spec = makeM2(M2_REVIEW[1]);
    const cm = new CompiledMachine(spec);
    const strong = spec.lottery.findIndex((e) => e.tag === 'scherry');
    const wins = (order: number) => {
      let w = 0;
      for (let seed = 0; seed < 400; seed++) {
        const at = new AtController(cm, 5, new Rng(seed));
        const ev = at.after({ mode: 'normal', bet: 3, pay: 0, flag: 0, drawn: 0, completed: 0, entry: strong, order });
        if (ev.some((x) => x.type === 'preStart')) w++;
      }
      return w;
    };
    expect(wins(0)).toBeGreaterThan(80);
    expect(wins(1)).toBe(wins(0));
    for (const o of [2, 3, 4, 5]) expect(wins(o)).toBe(0);
    // nor does the ceiling come closer
    const at = new AtController(cm, 0, new Rng(1));
    for (let g = 0; g < 2000; g++) at.after({ mode: 'normal', bet: 3, pay: 0, flag: 0, drawn: 0, completed: 0, entry: -1, order: 2 });
    expect([at.state, at.ceilingCount]).toEqual(['normal', 0]);
  });

  test('machine #2 never stops three alike on an inactive line without a win, and gives up no win for it', () => {
    const spec = makeM2(M2);
    const cm = new CompiledMachine(spec);
    const plain = new CompiledMachine({ ...spec, avoidFakeLines: false });
    const n = cm.reels.n;
    const count = (m: CompiledMachine, e: number) => {
      const c = m.caseFor(m.normal, e, m.bbMask, m.bonusMask);
      let wins = 0;
      let fakes = 0;
      for (let i = 0; i < n ** 3; i++) {
        const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
        const st = newStopState();
        for (const r of ORDERS[0]) pushStop(st, r, m.control.decide(c, st, r, press[r]));
        if (cm.reels.completed(st.pos)) wins++;
        else if (cm.control.fakes(st.pos)) fakes++;
      }
      return { wins, fakes };
    };
    let before = 0;
    for (const e of [-1, ...spec.lottery.keys()]) {
      const [a, b] = [count(cm, e), count(plain, e)];
      expect(a.wins, String(e)).toBe(b.wins);
      expect(a.fakes, String(e)).toBe(0);
      before += b.fakes;
    }
    expect(before).toBeGreaterThan(0);
  }, 60_000);
});
