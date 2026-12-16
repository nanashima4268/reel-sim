// Machine #3: node tools/m3.ts F|A|B|C [-c] [-v] [trials]   (F = the machine in play, A-C = the drafts of 2026-12-15)
import { artStats } from '../src/engine/art.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_5 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { makeM3, makeM3Form } from '../src/machines/m3.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import { M3_A, M3_B, M3_C } from '../src/machines/m3-draft.ts';
import { M3 } from '../src/machines/m3-final.ts';

const argv = process.argv.slice(2);
const drafts: Record<string, MachineSpec> = { A: makeM3(M3_A), B: makeM3(M3_B), C: makeM3(M3_C) };
const trials = Number(argv.find((x) => /^\d+$/.test(x)) ?? 40);
const spec = drafts[argv[0]] ?? makeM3Form(M3);
const cm = new CompiledMachine(spec);
console.log(spec.name);
for (const c of staticChecks(spec, REG_5)) if (!c.ok || argv.includes('-v')) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
if (argv.includes('-c')) {
  const cr = controlCheck(spec, ['BL']);
  console.log(`control scenarios ${cr.scenarios} violations ${cr.violations}`);
  for (const c of cr.capture) if (c.mustCapture ? c.rate < 1 : argv.includes('-v')) console.log(`  ${c.label} ${c.order ?? ''} ${(c.rate * 100).toFixed(1)}% must ${c.mustCapture}`);
}
const p = (x: number, d = 1) => (x * 100).toFixed(d) + '%';
for (const s of [0, 5]) {
  const rt: Record<string, number> = {};
  const m = new Machine(cm, s, new Rng(5));
  for (let i = 0; i < 200000; i++) if (m.play('max').mode === 'normal') rt[m.rt] = (rt[m.rt] ?? 0) + 1 / 200000;
  const mx = machineRateCompiled(cm, s, 'max', 300000, 1);
  const rd = machineRateCompiled(cm, s, 'random', 300000, 2);
  console.log(`設定${s + 1} 試験(最大) ${p(mx.rate)} 役比 ${p(mx.roleRatio)} RT高 ${p(rt.high)} / 適当 ${p(rd.rate)} 役比 ${p(rd.roleRatio)}`);
  for (const pl of ['skilled', 'casual', 'ignore'] as const) {
    const a = artStats(cm, s, pl, 1000000, 3 + s);
    console.log(`  ${pl}: 割 ${p(a.rate)} BIG 1/${a.bb.toFixed(0)}(${a.bbNet.toFixed(0)}) REG 1/${a.rb.toFixed(0)}(${a.rbNet.toFixed(0)}) ART初 1/${a.firstHit.toFixed(0)} [役${p(a.via.role, 0)} B${p(a.via.BB, 0)} R${p(a.via.RB, 0)} 天${p(a.via.ceiling, 0)}] ${a.artGames.toFixed(0)}G 純増${a.artNetPerGame.toFixed(2)} 準備${a.prepGames.toFixed(0)}G 獲得${a.artNet.toFixed(0)} ベース${a.base50.toFixed(1)}`);
  }
  if (trials) {
    const pm = passRate(cm, REG_5, s, 'max', trials, 10);
    const pr = passRate(cm, REG_5, s, 'random', trials, 20);
    console.log(`  合格率 連続する全区間 最大 ${p(pm.passSliding)} 適当 ${p(pr.passSliding)} / 区切った区間 最大 ${p(pm.passBlocks)} 適当 ${p(pr.passBlocks)}`, pm.failuresSliding, pr.failuresSliding);
  }
}
