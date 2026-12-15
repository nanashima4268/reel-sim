// Find the ART win scale that gives a target rate to the casual player: node tools/tune-m3.ts A|B|C [rate1] [rate6]
import { artStats } from '../src/engine/art.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { makeM3 } from '../src/machines/m3.ts';
import { M3_A, M3_B, M3_C } from '../src/machines/m3-draft.ts';
import { M3 } from '../src/machines/m3-final.ts';

const [key, t1 = '0.97', t6 = '1.10'] = process.argv.slice(2);
const base = { A: M3_A, B: M3_B, C: M3_C, F: M3 }[key as 'A'];
for (const [s, target] of [[0, Number(t1)], [5, Number(t6)]]) {
  let lo = 0.1;
  let hi = 2.5;
  let rate = 0;
  for (let i = 0; i < 9; i++) {
    const f = (lo + hi) / 2;
    const scale = (xs: number[]) => xs.map((x) => Math.min(65536, Math.round(x * f)));
    const art = { ...base.art, normal: Object.fromEntries(Object.entries(base.art.normal).map(([k, v]) => [k, scale(v)])), bonus: { BB: scale(base.art.bonus.BB), RB: scale(base.art.bonus.RB) }, ...(base.art.high ? { high: { ...base.art.high, normal: Object.fromEntries(Object.entries(base.art.high.normal).map(([k, v]) => [k, scale(v)])) } } : {}) };
    rate = artStats(new CompiledMachine(makeM3({ ...base, art })), s, 'casual', 1_500_000, 77).rate;
    if (rate < target) lo = f;
    else hi = f;
  }
  console.log(`${key} setting ${s + 1}: multiply k by ${((lo + hi) / 2).toFixed(3)} (rate ${(rate * 100).toFixed(2)}%)`);
}
