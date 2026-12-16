// Machine #1: node tools/validate.ts [games] [type tests per setting and player, default 1000; 0 = skip]
import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { passRateParallel, run } from './parallel.ts';

const spec = makeM1(M1_PARAMS);
const t0 = performance.now();
console.log('== static ==');
for (const c of staticChecks(spec, REG_6)) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
console.log('== control ==');
const cr = controlCheck(spec);
console.log(`scenarios ${cr.scenarios} violations ${cr.violations} together ${cr.together} (${((performance.now() - t0) / 1000).toFixed(1)}s)`);
for (const c of cr.capture) console.log(`${c.mustCapture ? '*' : ' '} ${c.label.padEnd(16)} ${(c.rate * 100).toFixed(1)}%`);
const games = Number(process.argv[2] ?? 2_000_000);
console.log('== rates ==');
const rates = [0, 1, 2, 3, 4, 5].map((s) => Promise.all([run('machineRateCompiled', spec, s, 'max', games, 1000 + s), run('machineRateCompiled', spec, s, 'random', games, 2000 + s)]));
for (let s = 0; s < 6; s++) {
  const [mx, rd] = await rates[s];
  console.log(`設定${s + 1} max ${(mx.rate * 100).toFixed(1)}% random ${(rd.rate * 100).toFixed(1)}% 役比 ${(mx.roleRatio * 100).toFixed(1)}% BB 1/${mx.bbProb.toFixed(0)} RB 1/${mx.rbProb.toFixed(0)}`);
}
const trials = Number(process.argv[3] ?? 1000);
if (trials) {
  console.log(`== type test（${trials}回、区切った区間／連続するすべての区間） ==`);
  const tests = [0, 1, 2, 3, 4, 5].map((s) => Promise.all([passRateParallel(spec, REG_6, s, 'max', trials, 5), passRateParallel(spec, REG_6, s, 'random', trials, 6)]));
  for (let s = 0; s < 6; s++) {
    const [mx, rd] = await tests[s];
    console.log(`設定${s + 1} 最大 ${(mx.passBlocks * 100).toFixed(1)}%／${(mx.passSliding * 100).toFixed(1)}% 適当 ${(rd.passBlocks * 100).toFixed(1)}%／${(rd.passSliding * 100).toFixed(1)}%`, mx.failuresSliding, rd.failuresSliding);
  }
}
console.log(`(${((performance.now() - t0) / 1000).toFixed(1)}s)`);
