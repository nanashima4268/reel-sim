// Numbers for the machine #2 option page: node tools/m2-options.ts A|B -> out/m2-<key>.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { AtController, atStats, playAt } from '../src/engine/at.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_6 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { machineRateCompiled, passRate } from '../src/engine/validate.ts';
import { makeM2 } from '../src/machines/m2.ts';
import { M2_A, M2_B } from '../src/machines/m2-draft.ts';

const key = process.argv[2] === 'B' ? 'B' : 'A';
const params = key === 'B' ? M2_B : M2_A;
const spec = makeM2(params);
const cm = new CompiledMachine(spec);
const DAY = 8000;
const SESSIONS = Number(process.env.SESSIONS ?? 500);
const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];

const settings = [];
for (let s = 0; s < 6; s++) {
  const at = atStats(cm, s, 'nav', 2_000_000, 100 + s);
  const ign = machineRateCompiled(cm, s, 'random', 300_000, 200 + s);
  const max = machineRateCompiled(cm, s, 'max', 300_000, 300 + s);
  const row: Record<string, unknown> = { setting: s + 1, at, rateIgnore: ign.rate, rateMax: max.rate };
  if (s === 0 || s === 5) {
    const pm = passRate(cm, REG_6, s, 'max', 100, 400 + s);
    const pr = passRate(cm, REG_6, s, 'random', 100, 500 + s);
    row.pass = { max: [pm.passSliding, pm.passBlocks], random: [pr.passSliding, pr.passBlocks], fails: { max: pm.failuresSliding, random: pr.failuresSliding } };
    // one-day sessions with the navigation followed
    const finals: number[] = [];
    const atNets: number[] = [];
    let limits = 0;
    let ats = 0;
    for (let k = 0; k < SESSIONS; k++) {
      const seed = 9000 + s * 100000 + k;
      const m = new Machine(cm, s, new Rng(seed));
      const ac = new AtController(cm, s, new Rng((seed ^ 0x2468ace0) >>> 0));
      const pr2 = new Rng(seed ^ 0x13579bdf);
      let diff = 0;
      let run = -1;
      for (let g = 0; g < DAY; g++) {
        const { result, events } = playAt(m, ac, 'nav', pr2);
        diff += result.pay - result.bet;
        if (run >= 0) run += result.pay - result.bet;
        for (const e of events) {
          if (e.type === 'atStart') run = 0;
          if (e.type === 'zoneEnd' && run >= 0) {
            atNets.push(run);
            ats++;
            if (e.reason === 'limit') limits++;
            run = -1;
          }
        }
      }
      finals.push(diff);
    }
    finals.sort((a, b) => a - b);
    atNets.sort((a, b) => a - b);
    row.day = {
      games: DAY,
      sessions: SESSIONS,
      pct: [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => q(finals, p)),
      plus: finals.filter((x) => x > 0).length / SESSIONS,
      over2000: finals.filter((x) => x >= 2000).length / SESSIONS,
      under2000: finals.filter((x) => x <= -2000).length / SESSIONS,
      atPct: [0.5, 0.9, 0.99].map((p) => q(atNets, p)),
      atMax: atNets[atNets.length - 1],
      limitShare: limits / ats,
      hist: (() => {
        const lo = -4000;
        const w = 500;
        const bins = Array(20).fill(0);
        for (const x of finals) bins[Math.max(0, Math.min(19, Math.floor((x - lo) / w)))]++;
        return { lo, w, bins };
      })(),
    };
  }
  settings.push(row);
  console.error(key, 'setting', s + 1, 'done');
}
mkdirSync('out', { recursive: true });
writeFileSync(`out/m2-${key}.json`, JSON.stringify({ key, params, settings }, null, 1));
