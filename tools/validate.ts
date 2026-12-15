import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';

const spec = makeM1(M1_PARAMS);
const t0 = performance.now();
console.log('== static ==');
for (const c of staticChecks(spec, REG_6)) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
console.log('== control ==');
const cr = controlCheck(spec);
console.log(`scenarios ${cr.scenarios} violations ${cr.violations} together ${cr.together} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);
for (const c of cr.capture) console.log(`${c.mustCapture ? '*' : ' '} ${c.label.padEnd(16)} ${(c.rate * 100).toFixed(1)}%`);
const cm = new CompiledMachine(spec);
const games = Number(process.argv[2] ?? 2_000_000);
console.log('== rates ==');
for (let s = 0; s < 6; s++) {
  const mx = machineRateCompiled(cm, s, 'max', games, 1000 + s);
  const rd = machineRateCompiled(cm, s, 'random', games, 2000 + s);
  console.log(`設定${s + 1} max ${(mx.rate * 100).toFixed(1)}% random ${(rd.rate * 100).toFixed(1)}% 役比 ${(mx.roleRatio * 100).toFixed(1)}% BB 1/${mx.bbProb.toFixed(0)} RB 1/${mx.rbProb.toFixed(0)}`);
}
console.log(`(${((performance.now() - t0) / 1000).toFixed(1)}s)`);
