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
