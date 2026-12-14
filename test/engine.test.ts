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
      return Array.from({ length: 2000 }, () => m.play('random').stops?.join(','));
    };
    expect(run()).toEqual(run());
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
