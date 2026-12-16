import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { makeM2, makeM2Form } from '../src/machines/m2.ts';
import { M2_A, M2_B } from '../src/machines/m2-draft.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { passRateParallel, run } from './parallel.ts';

const spec = process.argv.includes('B') ? makeM2(M2_B) : process.argv.includes('A') ? makeM2(M2_A) : makeM2Form(M2);
for (const c of staticChecks(spec, REG_6)) if (!c.ok || process.argv.includes('-v')) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
const t = performance.now();
const cr = controlCheck(spec, []);
console.log(`control scenarios ${cr.scenarios} violations ${cr.violations} (${((performance.now() - t) / 1000).toFixed(1)}s)`);
for (const c of cr.capture) if (!/ゼロ/.test(c.label) || c.label === 'ゼロボーナス') console.log(`  ${c.label.padEnd(14)} ${c.order ?? ''} ${(c.rate * 100).toFixed(1)}%`);
const trials = Number(process.argv.find((x) => /^\d+$/.test(x)) ?? 1000); // type tests per setting and player
const jobs = [0, 5].map((s) => ({
  s,
  rates: Promise.all([run('machineRateCompiled', spec, s, 'max', 200000, 1), run('machineRateCompiled', spec, s, 'random', 200000, 2)]),
  stats: (['nav', 'ignore'] as const).map((p) => run('atStats', spec, s, p, 400000, 3 + s)),
  tests: Promise.all([passRateParallel(spec, REG_6, s, 'max', trials, 10), passRateParallel(spec, REG_6, s, 'random', trials, 20)]),
}));
for (const { s, rates, stats, tests } of jobs) {
  const [mx, rd] = await rates;
  console.log(`設定${s + 1} 試験(最大) ${(mx.rate * 100).toFixed(1)}% 役比 ${(mx.roleRatio * 100).toFixed(1)}% / 適当打ち ${(rd.rate * 100).toFixed(1)}%`);
  for (const job of stats) {
    const a = await job;
    console.log(`  ${a.player}: 割 ${(a.rate * 100).toFixed(1)}% 初当たり 1/${a.firstHit.toFixed(0)} (CZ ${(a.via.cz * 100).toFixed(0)}% 直撃 ${(a.via.direct * 100).toFixed(0)}% 天井 ${(a.via.ceiling * 100).toFixed(0)}%) CZ 1/${a.czProb.toFixed(0)} 成功 ${(a.czSuccess * 100).toFixed(0)}% AT ${a.atGames.toFixed(0)}G 純増 ${a.atNetPerGame.toFixed(2)} 獲得 ${a.atNet.toFixed(0)} 完走 ${(a.limitShare * 100).toFixed(1)}%`);
  }
  const [pm, pr] = await tests;
  console.log(`  合格率(厳) 最大 ${(pm.passSliding * 100).toFixed(0)}% 適当 ${(pr.passSliding * 100).toFixed(0)}%`, pm.failuresSliding, pr.failuresSliding);
}
console.log(`試験 各${trials}回、合計 ${((performance.now() - t) / 1000).toFixed(1)}s`);
