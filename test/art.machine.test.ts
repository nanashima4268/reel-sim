import { describe, expect, test } from 'vitest';
import { ArtController, artStats, playArt } from '../src/engine/art.ts';
import { newStopState, ORDERS, pushStop } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_5 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, machineRateCompiled, staticChecks } from '../src/engine/validate.ts';
import { makeM3 } from '../src/machines/m3.ts';
import { M3_A, M3_B, M3_C } from '../src/machines/m3-draft.ts';

describe('machine #3 drafts (bonus + ART)', () => {
  test.each([M3_A, M3_B, M3_C])('$name keeps the 5号機 limits and the control never shows an unflagged role', (p) => {
    const spec = makeM3(p);
    expect(staticChecks(spec, REG_5).filter((c) => !c.ok)).toEqual([]);
    const r = controlCheck(spec, ['BL']);
    expect(r.violations).toBe(0);
    expect(r.capture.filter((c) => c.mustCapture && c.rate < 1)).toEqual([]);
    const cm = new CompiledMachine(spec);
    expect(machineRateCompiled(cm, 5, 'max', 300000, 1).rate).toBeLessThan(1.2);
  }, 120_000);

  test('the RT moves only by what is displayed; following the navigation never demotes it; ART games count only there', () => {
    const cm = new CompiledMachine(makeM3(M3_B));
    const m = new Machine(cm, 5, new Rng(1));
    const art = new ArtController(cm, 5, new Rng(2));
    const prng = new Rng(3);
    const up = cm.reels.mask(['UP']);
    const down = cm.reels.mask(['DN']);
    const issues: string[] = [];
    let wins = 0;
    let ends = 0;
    for (let g = 0; g < 200000; g++) {
      const rt = m.rt;
      const before = art.state;
      const held = m.held;
      const { result, nav, events } = playArt(m, art, 'casual', prng);
      if (nav && before === 'normal') issues.push(`nav outside ART ${g}`);
      if (before !== 'normal' && result.completed & down) issues.push(`demoted with navigation ${g}`);
      if (rt === 'low' && m.rt === 'high' && !(result.completed & up)) issues.push(`rose without the promotion replay ${g}`);
      if (before === 'art' && !held && result.mode === 'normal' && rt !== 'high') issues.push(`counted outside the high RT ${g}`);
      for (const e of events) if (e.type === 'artWin') wins++;
      else if (e.type === 'artEnd') ends++;
    }
    expect(issues).toEqual([]);
    expect(wins).toBeGreaterThan(300);
    expect(wins - ends).toBeLessThanOrEqual(1);
  }, 60_000);

  test('the ART gains medals with the navigation and the machine does not without it', () => {
    const cm = new CompiledMachine(makeM3(M3_C));
    expect(artStats(cm, 0, 'casual', 300000, 1).artNetPerGame).toBeGreaterThan(1.4);
    expect(artStats(cm, 0, 'ignore', 300000, 1).rate).toBeLessThan(0.8);
  }, 60_000);
});

import { emptyArtTally, estimateArt, tallyArt } from '../src/engine/estimate-art.ts';
import { M3 } from '../src/machines/m3-final.ts';

describe('machine #3 final', () => {
  const cm = new CompiledMachine(makeM3(M3));

  test('avoiding three alike on inactive lines changes no win in any order, and leaves none without a held bonus', () => {
    const plain = new CompiledMachine({ ...cm.spec, avoidFakeLines: false });
    const n = cm.reels.n;
    const count = (m: CompiledMachine, e: number, held: number, order: readonly number[]) => {
      const c = m.caseFor(m.normal, e, held, held ? m.bonusMask : 0);
      const wins: Record<number, number> = {};
      let fakes = 0;
      for (let i = 0; i < n ** 3; i++) {
        const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
        const st = newStopState();
        for (const r of order) pushStop(st, r, m.control.decide(c, st, r, press[r]));
        const done = cm.reels.completed(st.pos);
        wins[done] = (wins[done] ?? 0) + 1;
        if (!done) fakes += cm.control.fakes(st.pos);
      }
      delete wins[0];
      return { wins, fakes };
    };
    const bonus = (e: number) => e >= 0 && (cm.normal.masks[e] & cm.bonusMask) !== 0;
    for (const held of [0, cm.bbMask, cm.rbMask])
      for (const e of [-1, ...cm.spec.lottery.keys()])
        for (const order of ORDERS) {
          const a = count(cm, e, held, order);
          expect(a.wins, `${held} ${e} ${order}`).toEqual(count(plain, e, held, order).wins);
          if (!held && !bonus(e)) expect(a.fakes, `${e} ${order}`).toBe(0);
        }
  }, 120_000);
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const session = (setting: number, seed: number, games: number) => {
    const m = new Machine(cm, setting, new Rng(seed));
    const art = new ArtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0));
    const prng = new Rng(seed ^ 7);
    const tally = emptyArtTally();
    const log: string[] = [];
    const issues: string[] = [];
    let due = -1;
    for (let g = 0; g < games; g++) {
      const before = art.state;
      const { result: r, nav, events } = playArt(m, art, 'casual', prng);
      if (before === 'pre' && nav) issues.push(`navigation gives the 前兆 away ${g}`);
      for (const e of events) {
        if (e.type === 'artWin') due = g + e.pre;
        if (e.type === 'artReveal' && r.mode === 'normal' && g < due) issues.push(`announced early ${g}`);
      }
      const started = r.mode === 'normal' && m.mode !== 'normal' ? (m.mode as 'BB' | 'RB') : null;
      tallyArt(tally, before, r.mode, r.mode === 'normal' && r.entry >= 0 ? tagOf[r.entry] : undefined, events, started, r.mode !== 'normal' && m.mode === 'normal');
      log.push(`${r.stops}:${m.rt}:${art.state}:${art.left}`);
    }
    return { tally, log, issues };
  };

  test('limits, control, 前兆 timing and replay', () => {
    expect(staticChecks(cm.spec, REG_5).filter((c) => !c.ok)).toEqual([]);
    const a = session(3, 5, 60000);
    expect(a.issues).toEqual([]);
    expect(session(3, 5, 60000).log).toEqual(a.log);
  }, 60_000);

  test('the estimate leans to the true setting', () => {
    const flat = Array(6).fill(1 / 6);
    for (const s of [0, 5]) {
      let mean = 0;
      for (let k = 0; k < 12; k++) mean += estimateArt(cm.spec, session(s, 300 + k, 16000).tally, flat).total[s] / 12;
      expect(mean).toBeGreaterThan(0.2);
    }
  }, 120_000);
});
