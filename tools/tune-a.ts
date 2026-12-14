import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { passRate } from '../src/engine/validate.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { OPTION_DEFS, optionParams } from '../src/machines/m1-options.ts';
import { solvePlum } from './tune.ts';
const a = process.argv.slice(2).map(Number);
const base = OPTION_DEFS[0];
const def = { ...base, target: [0.97, 0.985, 1.005, 1.03, a[0], a[1]], bb: [...base.bb.slice(0, 4), a[2], a[3]], rb: [...base.rb.slice(0, 4), a[4], a[5]] };
const draft = optionParams(def, Array(6).fill(5.7));
const plum = def.target.map((t, s) => solvePlum(draft, s, t));
const cm = new CompiledMachine(makeM1(optionParams(def, plum)));
for (const s of [4, 5]) {
  const r = passRate(cm, REG_6, s, "max", 1500, 777 + s * 131);
  console.log(`設定${s + 1} 目標${def.target[s]} 合格率(厳) ${(r.passSliding * 100).toFixed(1)}% ±${(Math.sqrt(r.passSliding * (1 - r.passSliding) / 1500) * 200).toFixed(1)}`);
}
