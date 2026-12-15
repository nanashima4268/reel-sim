/**
 * Measures the review options with the real engine -> out/gameplay-m1.json, out/gameplay-m2.json
 *   node tools/gameplay-options.ts m1|m2 [games per setting, default 4000000]
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { ORDERS, newStopState, pushStop } from '../src/engine/control.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { makeM2 } from '../src/machines/m2.ts';
import { M1_REVIEW, M2_REVIEW } from '../src/machines/review-options.ts';
import { atMachine, normalMachine, quant } from './gameplay.ts';

const which = process.argv[2] === 'm1' ? 'm1' : 'm2';
const G = Number(process.argv[3] ?? 4_000_000);
const T = which === 'm1' ? 1000 : 300; // #1 runs close to the limits
const mean = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
const days = (d: number[]) => ({ sd: Math.sqrt(mean(d.map((x) => (x - mean(d)) ** 2))), q: [0.1, 0.25, 0.5, 0.75, 0.9].map((q) => quant(d, q)), win: d.filter((x) => x > 0).length / d.length, big: d.filter((x) => x >= 2000).length / d.length, n: d.length });

const specs = which === 'm1' ? [makeM1(M1_PARAMS), ...M1_REVIEW.map(makeM1)] : [makeM2(M2), ...M2_REVIEW.map(makeM2)];
const out = specs.map((spec, k) => {
  const cm = new CompiledMachine(spec);
  const bad = staticChecks(spec, REG_6).filter((c) => !c.ok).map((c) => c.name);
  const cc = controlCheck(spec);
  const missed = cc.capture.filter((c) => c.mustCapture && c.rate < 1).map((c) => c.label);
  console.log(k, spec.name, 'NG', bad.length, '違反', cc.violations, '同時', cc.together, '取りこぼし不可の役', missed.join() || 'OK');
  let reach = 0;
  if (spec.reach) {
    const n = cm.reels.n;
    let t = 0;
    for (let i = 0; i < n ** 3; i++) {
      const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
      const st = newStopState();
      for (const r of ORDERS[0]) pushStop(st, r, cm.control.decide(cm.plain(cm.bbMask), st, r, press[r]));
      if (cm.reels.completed(st.pos)) continue;
      t++;
      if (cm.control.isReach(st.pos)) reach++;
    }
    reach /= t;
  }
  const settings = [0, 1, 2, 3, 4, 5].map((s) => {
    const max = machineRateCompiled(cm, s, 'max', G, 100 + s);
    const random = machineRateCompiled(cm, s, 'random', G, 200 + s).rate;
    const pass = { max: passRate(cm, REG_6, s, 'max', T, 5).passSliding, random: passRate(cm, REG_6, s, 'random', T, 6).passSliding };
    let row: Record<string, unknown>;
    if (which === 'm1') {
      const a = normalMachine(cm, s, 'cherry', G);
      const f = normalMachine(cm, s, 'full', G);
      row = { rate: a.rate, full: f.rate, per50: a.per50, bb: max.bbProb, rb: max.rbProb, bonus: a.bonus, day: days(a.days) };
    } else {
      const r = atMachine(cm, s, G);
      const c = atMachine(cm, s, G / 4, 'center');
      row = { rate: r.rate, center: c.rate, per50: r.per50, hit: r.hit, cz: r.cz, czWin: r.czWin, at: { mean: mean(r.nets), q: [0.5, 0.9, 0.99].map((q) => quant(r.nets, q)), over1000: r.nets.filter((x) => x >= 1000).length / r.nets.length, over2000: r.nets.filter((x) => x >= 2000).length / r.nets.length }, wait: [0.5, 0.9].map((q) => quant(r.waits, q)), day: days(r.days) };
    }
    console.log(`  設定${s + 1}`, JSON.stringify({ ...row, max: max.rate, random, pass }, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)));
    return { ...row, max: max.rate, random, pass };
  });
  return { id: spec.id, name: spec.name, checks: { bad, violations: cc.violations, together: cc.together, missed, scenarios: cc.scenarios }, reach, settings };
});
mkdirSync('out', { recursive: true });
writeFileSync(`out/gameplay-${which}.json`, JSON.stringify({ games: G, options: out }));
