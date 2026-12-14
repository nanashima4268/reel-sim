// Solve plum per setting for each option, then run rates, control check and pass rates. Writes out/m1-options.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { OPTION_DEFS, optionParams } from '../src/machines/m1-options.ts';
import { analyticRate, solvePlum } from './tune.ts';

const games = Number(process.argv[2] ?? 3_000_000);
const trials = Number(process.argv[3] ?? 300);
const results = [];
for (const def of OPTION_DEFS) {
  const draft = optionParams(def, Array(6).fill(5.7));
  const plum = def.target.map((t, s) => solvePlum(draft, s, t));
  const params = optionParams(def, plum);
  const spec = makeM1(params);
  const cm = new CompiledMachine(spec);
  const st = staticChecks(spec, REG_6);
  const ctl = controlCheck(spec);
  const settings = [];
  for (let s = 0; s < 6; s++) {
    const an = analyticRate(params, s);
    const mx = machineRateCompiled(cm, s, 'max', games, 11 + s);
    const rd = machineRateCompiled(cm, s, 'random', games, 21 + s);
    const pm = passRate(cm, REG_6, s, 'max', trials, 31000 + s * 997);
    const pr = passRate(cm, REG_6, s, 'random', trials, 61000 + s * 991);
    settings.push({
      setting: s + 1,
      bb: def.bb[s], rb: def.rb[s], plum: plum[s], cherry: params.cherry[s],
      bbCherry: def.bbCherry[s], rbCherry: def.rbCherry[s],
      rateAnalytic: an.rate, roleRatio: an.roleRatio,
      rateMax: mx.rate, rateRandom: rd.rate,
      passMax: { sliding: pm.passSliding, blocks: pm.passBlocks, fail: pm.failuresSliding },
      passRandom: { sliding: pr.passSliding, blocks: pr.passBlocks, fail: pr.failuresSliding },
    });
    const f = (x: number) => (x * 100).toFixed(1);
    console.log(`${def.key} 設定${s + 1} 割(理論) ${f(an.rate)} 割(目押しなし) ${f(rd.rate)} 役比 ${f(an.roleRatio)} 合格(厳/緩) 最大獲得 ${f(pm.passSliding)}/${f(pm.passBlocks)} 目押しなし ${f(pr.passSliding)}/${f(pr.passBlocks)}`);
  }
  results.push({ key: def.key, title: def.title, summary: def.summary, params, static: st, control: { scenarios: ctl.scenarios, violations: ctl.violations, capture: ctl.capture }, settings });
}
mkdirSync('out', { recursive: true });
writeFileSync('out/m1-options.json', JSON.stringify({ games, trials, generated: new Date().toString(), results }, null, 1));
console.log('wrote out/m1-options.json');
