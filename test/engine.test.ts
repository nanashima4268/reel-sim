import { createHash } from 'node:crypto';
import { describe, expect, test } from 'vitest';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';

const spec = makeM1(M1_PARAMS);

describe('rng', () => {
  test('same seed gives the same sequence', () => {
    const a = new Rng(123);
    const b = new Rng(123);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });
});

describe('machine #1', () => {
  test('passes every static regulation check', () => {
    expect(staticChecks(spec, REG_6).filter((c) => !c.ok)).toEqual([]);
  });

  test('control never displays an unwon role, and must-capture roles always line up', () => {
    const r = controlCheck(spec);
    expect(r.violations).toBe(0);
    for (const c of r.capture.filter((x) => x.mustCapture)) expect(c.rate).toBe(1);
  }, 60_000);

  test('same seed replays the same games', () => {
    const cm = new CompiledMachine(spec);
    const run = () => {
      const m = new Machine(cm, 5, new Rng(7));
      return Array.from({ length: 2000 }, () => {
        const { stops, pay } = m.play('random');
        return [stops, pay];
      });
    };
    const games = run();
    expect(games).toEqual(run());
    // Payout and all three stop positions. Updated 2026-12-15 (was 7a72c5de…, baseline b2549a3): a held bonus
    // and a replay no longer line up together (docs/specs/engine.md): 59b39cd5…; then the odds and リーチ目 of
    // option B, chosen by the user (docs/decisions/0002-m1-numbers.md): b14e9edd…; updated 2026-12-16: new strips,
    // control and odds, chosen by the user (docs/decisions/0013-m1-real-machine-feel.md).
    expect(createHash('sha256').update(JSON.stringify(games)).digest('hex')).toBe(
      'ab87797c724373ace19c3c0da24d13cafb44aa545d730df2a9228852d2a54fb5',
    );
  });
});

import { eventProbs, INTERNAL_EVENTS, posterior } from '../src/engine/estimate.ts';

describe('setting estimate', () => {
  test('internal counts from a long run point at the true setting', () => {
    const cm = new CompiledMachine(spec);
    const p = eventProbs(spec, INTERNAL_EVENTS);
    const entries = spec.lottery.map((e) => ({ mask: cm.reels.mask(e.roles), roles: e.roles }));
    for (const truth of [0, 5]) {
      const m = new Machine(cm, truth, new Rng(99 + truth));
      const counts = INTERNAL_EVENTS.map(() => 0);
      let n = 0;
      for (let g = 0; g < 60000; g++) {
        const r = m.play('max');
        if (r.mode !== 'normal') continue;
        n++;
        const e = entries.find((x) => x.mask === r.drawn);
        if (e) INTERNAL_EVENTS.forEach((ev, i) => ev.match(e.roles) && counts[i]++);
      }
      const post = posterior(p, counts, n, Array(6).fill(1 / 6));
      expect(post.indexOf(Math.max(...post))).toBe(truth);
    }
  });
});

import { ORDERS } from '../src/engine/control.ts';
import { ordersMatching } from '../src/engine/machine.ts';
import { controlCheck as orderControlCheck } from '../src/engine/validate.ts';

describe('stop-order roles', () => {
  // machine #1 reels with two order-dependent plum flags added
  const ordered = {
    ...spec,
    lottery: [
      ...spec.lottery,
      { roles: ['PL'], weights: Array(6).fill(4000), order: { correct: ['L**'], hit: ['PL'], miss: [] } },
      { roles: ['PL', 'CH'], weights: Array(6).fill(4000), order: { correct: ['CRL'], hit: ['PL'], miss: ['CH'] } },
    ],
  };

  test('order patterns', () => {
    expect(ordersMatching('L**')).toEqual([0, 1]);
    expect(ordersMatching('CRL').map((i) => ORDERS[i].join(''))).toEqual(['120']);
    expect(ordersMatching('***')).toHaveLength(6);
  });

  test('correct order always pays, wrong order never shows the hit role', () => {
    const r = orderControlCheck(ordered);
    expect(r.violations).toBe(0);
    // rows without a held bonus (held variants also aim at the bonus and are not must-capture)
    const rows = r.capture.filter((c) => c.order && !/BIG|REG/.test(c.label));
    expect(rows.filter((c) => c.order === 'correct').map((c) => c.rate)).toEqual([1, 1]);
    // wrong order of the plum-only flag aims at nothing, so it has no row; the cherry miss is partial
    const wrong = rows.filter((c) => c.order === 'wrong');
    expect(wrong).toHaveLength(1);
    expect(wrong[0].rate).toBeGreaterThan(0);
  }, 120_000);

  test('machine reports entry and order; the max player takes the best order', () => {
    const cm = new CompiledMachine(ordered);
    const e6 = ordered.lottery.length - 1;
    expect(cm.correctOrders(cm.normal, e6)).toEqual(ordersMatching('CRL'));
    const m = new Machine(cm, 0, new Rng(5));
    let seen = 0;
    for (let g = 0; g < 4000; g++) {
      if (m.mode !== 'normal') {
        m.play('random');
        continue;
      }
      m.begin();
      const order = ORDERS[g % 6];
      for (const r of order) m.stopReel(r, (g * 7 + r * 5) % 21);
      const res = m.finish();
      expect(res.order).toBe(g % 6);
      if (res.entry === e6) {
        seen++;
        const plum = (res.completed & cm.reels.mask(['PL'])) !== 0;
        expect(plum).toBe(order.join('') === '120');
      }
    }
    expect(seen).toBeGreaterThan(100);
    const mx = new Machine(cm, 0, new Rng(6));
    for (let g = 0; g < 4000; g++) {
      const res = mx.play('max');
      if (res.mode === 'normal' && res.entry >= spec.lottery.length) expect(res.completed & cm.reels.mask(['PL'])).not.toBe(0);
    }
  });
});

describe('zero bonus and RT', () => {
  // machine #1 with BIG turned into an avoided bonus and a higher replay rate while a bonus is held
  const rp = spec.lottery[0];
  const zero = {
    ...spec,
    roles: spec.roles.map((r) => (r.id === 'BB' ? { ...r, avoid: true } : r)),
    lottery: [{ ...rp, rtWeights: { held: Array(6).fill(Math.round(65536 / 3)) } }, ...spec.lottery.slice(1)],
    rt: { initial: 'base', states: [{ id: 'base' }, { id: 'held' }], on: [{ event: 'flag' as const, to: 'held' }, { event: 'end' as const, to: 'base' }] },
  };

  test('static checks include every RT state', () => {
    const st = staticChecks(zero, REG_6);
    expect(st.filter((c) => !c.ok)).toEqual([]);
    expect(st.filter((c) => c.name.startsWith('リプレイ確率')).length).toBe(12);
  });

  test('random presses almost never line up an avoided bonus; the max player always does', () => {
    const cm = new CompiledMachine(zero);
    const m = new Machine(cm, 0, new Rng(11));
    let heldGames = 0;
    let bigs = 0;
    let replays = 0;
    for (let g = 0; g < 30000; g++) {
      const wasHeld = m.held === cm.bbMask && m.mode === 'normal';
      const r = m.play('random');
      if (m.mode === 'BB' && r.mode === 'normal') bigs++;
      if (wasHeld) {
        heldGames++;
        expect(m.rt === 'held' || m.mode !== 'normal').toBe(true);
        if (r.completed & cm.replayMask) replays++;
      }
    }
    expect(heldGames).toBeGreaterThan(5000);
    expect(bigs).toBeLessThan(5);
    expect(replays / heldGames).toBeGreaterThan(0.3);
    const mx = new Machine(cm, 0, new Rng(12));
    for (let g = 0; g < 5000; g++) {
      const r = mx.play('max');
      if (r.mode === 'normal' && r.flag & cm.bbMask) expect(mx.mode).toBe('BB');
    }
  });
});

import { AtController, atStats, playAt } from '../src/engine/at.ts';
import { makeM2, makeM2Form } from '../src/machines/m2.ts';
import { M2_A, M2_B } from '../src/machines/m2-draft.ts';

describe('machine #2 (AT)', () => {
  for (const params of [M2_A, M2_B]) {
    const s2 = makeM2(params);
    test(`${params.id}: static checks and control`, () => {
      expect(staticChecks(s2, REG_6).filter((c) => !c.ok)).toEqual([]);
      const r = controlCheck(s2, []);
      expect(r.violations).toBe(0);
      for (const c of r.capture.filter((x) => x.order === 'correct' && !/ゼロ/.test(x.label))) expect(c.rate).toBe(1);
      expect(r.capture.find((x) => x.label === 'リプレイ')?.rate).toBe(1);
    }, 120_000);
  }

  test('navigation shows only inside AT, the zone ends at the net limit, and the run replays', () => {
    const cm = new CompiledMachine(makeM2(M2_B));
    const run = () => {
      const m = new Machine(cm, 5, new Rng(1));
      const at = new AtController(cm, 5, new Rng(2));
      const prng = new Rng(3);
      const log: string[] = [];
      let navOutsideAt = 0;
      let maxNet = 0;
      for (let g = 0; g < 60000; g++) {
        const state = at.state;
        const { result, nav, events } = playAt(m, at, 'nav', prng);
        if (nav && state !== 'at') navOutsideAt++;
        if (at.inZone) maxNet = Math.max(maxNet, at.zoneNet - at.zoneLow);
        log.push(`${result.stops}:${events.map((e) => e.type).join('/')}`);
      }
      return { log, navOutsideAt, maxNet };
    };
    const a = run();
    expect(a.navOutsideAt).toBe(0);
    expect(a.maxNet).toBeLessThan(2400);
    expect(run().log).toEqual(a.log);
  });

  test('following the navigation pays clearly more than ignoring it', () => {
    const cm = new CompiledMachine(makeM2(M2_A));
    const nav = atStats(cm, 0, 'nav', 300000, 1);
    const ign = atStats(cm, 0, 'ignore', 300000, 1);
    expect(nav.atNetPerGame).toBeGreaterThan(2.5);
    expect(ign.atNetPerGame).toBeLessThan(0);
    expect(nav.rate - ign.rate).toBeGreaterThan(0.2);
  }, 60_000);
});

import { Director } from '../src/engine/show.ts';
import { emptyTally, estimateAt, tallyGame } from '../src/engine/estimate-at.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';

describe('machine #2 final (前兆, director, estimate)', () => {
  const cm = new CompiledMachine(makeM2Form(M2));
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const session = (setting: number, seed: number, games: number) => {
    const m = new Machine(cm, setting, new Rng(seed));
    const at = new AtController(cm, setting, new Rng(seed ^ 0x2468ace0));
    const dir = new Director(M2_SHOW, setting, seed ^ 0x0f0f0f0f);
    const prng = new Rng(seed ^ 7);
    const tally = emptyTally();
    const issues: string[] = [];
    let pending: { target: string; at: number } | null = null;
    for (let g = 0; g < games; g++) {
      const before = at.state;
      const { result, nav, events } = playAt(m, at, 'nav', prng);
      if (nav && before === 'pre') issues.push(`nav in 前兆 at ${g}`);
      for (const e of events) {
        if (e.type === 'preStart') pending = { target: e.target, at: g + e.games };
        if ((e.type === 'czStart' || e.type === 'atStart') && pending) {
          if (pending.at !== g) issues.push(`前兆 length off at ${g}`);
          pending = null;
        }
      }
      const tag = result.entry >= 0 ? tagOf[result.entry] : undefined;
      const stage = dir.stage.kind;
      const screen = dir.after(at, result.mode === 'normal' ? tag : undefined, events, result.mode).screen;
      if (dir.stage.kind === 'pre' && dir.realPre !== (at.state === 'pre')) issues.push(`stage mismatch at ${g}`);
      tallyGame(tally, cm.spec.at!, M2_SHOW, { before, mode: result.mode, tag: result.mode === 'normal' ? tag : undefined, order: result.order, events, stage: [stage, dir.stage.kind], screen });
    }
    return { tally, issues };
  };

  test('前兆 ends exactly on time, no navigation during it, the stage follows the AT layer', () => {
    const { issues, tally } = session(3, 11, 60000);
    expect(issues).toEqual([]);
    expect(Object.values(tally.screens).reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
  }, 60_000);

  test('the estimate leans to the true setting and guarantees never rule it out', () => {
    const flat = Array(6).fill(1 / 6);
    for (const s of [0, 5]) {
      let mean = 0;
      for (let k = 0; k < 6; k++) {
        const est = estimateAt(cm.spec, M2_SHOW, session(s, 100 + k, 8000).tally, flat);
        expect(est.total[s]).toBeGreaterThan(0);
        mean += est.total[s] / 6;
      }
      // a blind guess is 0.167; the options of 2026-12-15 differ less by setting than the first numbers (was 0.25)
      expect(mean).toBeGreaterThan(0.19);
    }
  }, 120_000);
});

import { REG_5 } from '../src/engine/regulation.ts';
import { passRate } from '../src/engine/validate.ts';

describe('5号機 regulation profile', () => {
  test('its limits are applied: a long BIG is legal only there, and the old test windows are used', () => {
    const spec = makeM2Form(M2);
    const long = { ...spec, bb: { ...spec.bb, endWhenPaidOver: 400 } };
    const big = (reg: typeof REG_5) => staticChecks(long, reg).find((c) => c.name === 'BIGの終了枚数')!.ok;
    expect(big(REG_5)).toBe(true);
    expect(big(REG_6)).toBe(false);
    const cm = new CompiledMachine(spec);
    const names = Object.keys(passRate(cm, { ...REG_5, tests: REG_5.tests.map((t) => ({ ...t, hi: 0.1 })) }, 0, 'max', 1, 1).failuresSliding);
    expect(names).toEqual(['400G上限', '6000G上限', '17500G上限']);
  });
});
