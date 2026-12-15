import { describe, expect, test } from 'vitest';
import { ArtController, artStats, playArt } from '../src/engine/art.ts';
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
