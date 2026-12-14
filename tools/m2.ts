import { atStats } from '../src/engine/at.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { makeM2 } from '../src/machines/m2.ts';
import { M2_A, M2_B } from '../src/machines/m2-draft.ts';
import { M2 } from '../src/machines/m2-final.ts';

const spec = makeM2(process.argv.includes('B') ? M2_B : process.argv.includes('A') ? M2_A : M2);
for (const c of staticChecks(spec, REG_6)) if (!c.ok || process.argv.includes('-v')) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
let t = performance.now();
const cr = controlCheck(spec, []);
console.log(`control scenarios ${cr.scenarios} violations ${cr.violations} (${((performance.now() - t) / 1000).toFixed(1)}s)`);
for (const c of cr.capture) if (!/ゼロ/.test(c.label) || c.label === 'ゼロボーナス') console.log(`  ${c.label.padEnd(14)} ${c.order ?? ''} ${(c.rate * 100).toFixed(1)}%`);
const cm = new CompiledMachine(spec);
for (const s of [0, 5]) {
  const mx = machineRateCompiled(cm, s, 'max', 200000, 1);
  const rd = machineRateCompiled(cm, s, 'random', 200000, 2);
  console.log(`設定${s + 1} 試験(最大) ${(mx.rate * 100).toFixed(1)}% 役比 ${(mx.roleRatio * 100).toFixed(1)}% / 適当打ち ${(rd.rate * 100).toFixed(1)}%`);
  for (const p of ['nav', 'ignore'] as const) {
    const a = atStats(cm, s, p, 400000, 3 + s);
    console.log(`  ${p}: 割 ${(a.rate * 100).toFixed(1)}% 初当たり 1/${a.firstHit.toFixed(0)} (CZ ${(a.via.cz * 100).toFixed(0)}% 直撃 ${(a.via.direct * 100).toFixed(0)}% 天井 ${(a.via.ceiling * 100).toFixed(0)}%) CZ 1/${a.czProb.toFixed(0)} 成功 ${(a.czSuccess * 100).toFixed(0)}% AT ${a.atGames.toFixed(0)}G 純増 ${a.atNetPerGame.toFixed(2)} 獲得 ${a.atNet.toFixed(0)} 完走 ${(a.limitShare * 100).toFixed(1)}%`);
  }
  t = performance.now();
  const pm = passRate(cm, REG_6, s, 'max', 30, 10);
  const pr = passRate(cm, REG_6, s, 'random', 30, 20);
  console.log(`  合格率(厳) 最大 ${(pm.passSliding * 100).toFixed(0)}% 適当 ${(pr.passSliding * 100).toFixed(0)}%`, pm.failuresSliding, pr.failuresSliding, `${((performance.now() - t) / 1000).toFixed(1)}s`);
}
