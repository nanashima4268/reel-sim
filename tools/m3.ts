// Machine #3: node tools/m3.ts F|A|B|C [-c] [-v] [trials]   (F = the machine in play, A-C = the drafts of 2026-12-15)
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_5 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, staticChecks } from '../src/engine/validate.ts';
import { makeM3, makeM3Form } from '../src/machines/m3.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import { M3_A, M3_B, M3_C } from '../src/machines/m3-draft.ts';
import { M3 } from '../src/machines/m3-final.ts';
import { passRateParallel, run, task } from './parallel.ts';

/** share of normal-state games in each RT state, for the max player */
export function rtShare(cm: CompiledMachine, setting: number, games: number, seed: number): Record<string, number> {
  const rt: Record<string, number> = {};
  const m = new Machine(cm, setting, new Rng(seed));
  for (let i = 0; i < games; i++) if (m.play('max').mode === 'normal') rt[m.rt] = (rt[m.rt] ?? 0) + 1 / games;
  return rt;
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const drafts: Record<string, MachineSpec> = { A: makeM3(M3_A), B: makeM3(M3_B), C: makeM3(M3_C) };
  const trials = Number(argv.find((x) => /^\d+$/.test(x)) ?? 40);
  const spec = drafts[argv[0]] ?? makeM3Form(M3);
  const rts = task(import.meta.url, 'rtShare', rtShare);
  // queued before the control check, so the workers run while this thread checks
  const jobs = [0, 5].map((s) => ({
    s,
    rt: rts(spec, s, 200000, 5),
    mx: run('machineRateCompiled', spec, s, 'max', 300000, 1),
    rd: run('machineRateCompiled', spec, s, 'random', 300000, 2),
    art: (['skilled', 'casual', 'ignore'] as const).map((pl) => run('artStats', spec, s, pl, 1000000, 3 + s)),
    pass: trials ? Promise.all([passRateParallel(spec, REG_5, s, 'max', trials, 10), passRateParallel(spec, REG_5, s, 'random', trials, 20)]) : null,
  }));
  console.log(spec.name);
  for (const c of staticChecks(spec, REG_5)) if (!c.ok || argv.includes('-v')) console.log(c.ok ? 'OK ' : 'NG ', c.name, c.detail);
  if (argv.includes('-c')) {
    const cr = controlCheck(spec, ['BL']);
    console.log(`control scenarios ${cr.scenarios} violations ${cr.violations}`);
    for (const c of cr.capture) if (c.mustCapture ? c.rate < 1 : argv.includes('-v')) console.log(`  ${c.label} ${c.order ?? ''} ${(c.rate * 100).toFixed(1)}% must ${c.mustCapture}`);
  }
  const p = (x: number, d = 1) => (x * 100).toFixed(d) + '%';
  for (const j of jobs) {
    const [rt, mx, rd] = await Promise.all([j.rt, j.mx, j.rd]);
    console.log(`設定${j.s + 1} 試験(最大) ${p(mx.rate)} 役比 ${p(mx.roleRatio)} RT高 ${p(rt.high ?? 0)} / 適当 ${p(rd.rate)} 役比 ${p(rd.roleRatio)}`);
    for (const job of j.art) {
      const a = await job;
      // a player who never leaves the preparation has no ART games to average over
      const artPart = a.artGames ? `${a.artGames.toFixed(0)}G 純増${a.artNetPerGame.toFixed(2)} 準備${a.prepGames.toFixed(0)}G 獲得${a.artNet.toFixed(0)}` : 'ART 0G（準備から進まない）';
      console.log(`  ${a.player}: 割 ${p(a.rate)} BIG 1/${a.bb.toFixed(0)}(${a.bbNet.toFixed(0)}) REG 1/${a.rb.toFixed(0)}(${a.rbNet.toFixed(0)}) ART初 1/${a.firstHit.toFixed(0)} [役${p(a.via.role, 0)} B${p(a.via.BB, 0)} R${p(a.via.RB, 0)} 天${p(a.via.ceiling, 0)}] ${artPart} ベース${a.base50.toFixed(1)}`);
    }
    if (j.pass) {
      const [pm, pr] = await j.pass;
      console.log(`  合格率 連続する全区間 最大 ${p(pm.passSliding)} 適当 ${p(pr.passSliding)} / 区切った区間 最大 ${p(pm.passBlocks)} 適当 ${p(pr.passBlocks)}`, pm.failuresSliding, pr.failuresSliding);
    }
  }
}
