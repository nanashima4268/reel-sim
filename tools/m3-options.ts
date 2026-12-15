// Numbers for the machine #3 option page: node tools/m3-options.ts A|B|C -> out/m3-<key>.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { ArtController, artStats, playArt } from '../src/engine/art.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { REG_5 } from '../src/engine/regulation.ts';
import { Rng } from '../src/engine/rng.ts';
import { controlCheck, machineRateCompiled, passRate, staticChecks } from '../src/engine/validate.ts';
import { makeM3 } from '../src/machines/m3.ts';
import { M3_A, M3_B, M3_C } from '../src/machines/m3-draft.ts';
import { M3 } from '../src/machines/m3-final.ts';

const key = process.argv[2] as 'A' | 'B' | 'C';
const params = { A: M3_A, B: M3_B, C: M3_C, F: M3 }[key];
const spec = makeM3(params);
const cm = new CompiledMachine(spec);
const DAY = 8000;
const SESSIONS = Number(process.env.SESSIONS ?? 500);
const q = (xs: number[], p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))];
const bad = staticChecks(spec, REG_5).filter((c) => !c.ok);
const cr = controlCheck(spec, ['BL']);
const missed = cr.capture.filter((c) => c.mustCapture && c.rate < 1).length;

const settings = [];
for (let s = 0; s < 6; s++) {
  const row: Record<string, unknown> = {
    setting: s + 1,
    casual: artStats(cm, s, 'casual', 5_000_000, 100 + s),
    skilled: artStats(cm, s, 'skilled', 2_000_000, 150 + s).rate,
    ignore: artStats(cm, s, 'ignore', 1_000_000, 200 + s).rate,
    max: machineRateCompiled(cm, s, 'max', 1_000_000, 300 + s).rate,
    random: machineRateCompiled(cm, s, 'random', 1_000_000, 350 + s).rate,
  };
  const pm = passRate(cm, REG_5, s, 'max', 200, 400 + s);
  const pr = passRate(cm, REG_5, s, 'random', 200, 5000 + s);
  row.pass = { max: pm.passSliding, random: pr.passSliding, fails: { max: pm.failuresSliding, random: pr.failuresSliding } };
  if (s === 0 || s === 5) {
    const finals: number[] = [];
    const arts: number[] = [];
    for (let k = 0; k < SESSIONS; k++) {
      const seed = 9000 + s * 100000 + k;
      const m = new Machine(cm, s, new Rng(seed));
      const art = new ArtController(cm, s, new Rng((seed ^ 0x2468ace0) >>> 0));
      const prng = new Rng(seed ^ 0x13579bdf);
      let diff = 0;
      let run = NaN;
      for (let g = 0; g < DAY; g++) {
        const { result, events } = playArt(m, art, 'casual', prng);
        diff += result.pay - result.bet;
        run += result.pay - result.bet;
        for (const e of events) {
          if (e.type === 'artWin') run = 0;
          if (e.type === 'artEnd') (arts.push(run), (run = NaN));
        }
      }
      finals.push(diff);
    }
    finals.sort((a, b) => a - b);
    arts.sort((a, b) => a - b);
    const bins = Array(20).fill(0);
    for (const x of finals) bins[Math.max(0, Math.min(19, Math.floor((x + 5000) / 500)))]++;
    row.day = {
      pct: [0.05, 0.25, 0.5, 0.75, 0.95].map((p) => q(finals, p)),
      plus: finals.filter((x) => x > 0).length / SESSIONS,
      over2000: finals.filter((x) => x >= 2000).length / SESSIONS,
      under2000: finals.filter((x) => x <= -2000).length / SESSIONS,
      artPct: [0.5, 0.9, 0.99].map((p) => q(arts, p)),
      hist: { lo: -5000, w: 500, bins },
    };
  }
  settings.push(row);
}
mkdirSync('out', { recursive: true });
writeFileSync(`out/m3-${key}.json`, JSON.stringify({ key, params, sessions: SESSIONS, checks: { bad, scenarios: cr.scenarios, violations: cr.violations, missed }, settings }, null, 1));
