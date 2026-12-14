// How well can settings be told apart from observable counts? Bayesian posterior over 6 settings (uniform prior).
// Observables per normal game: BIG, REG, plum, cherry (incl. overlaps), and "cherry+REG" (cherry seen with lamp at REG).
import { readFileSync, writeFileSync } from 'node:fs';
import { Rng } from '../src/engine/rng.ts';

const data = JSON.parse(readFileSync('out/m1-options.json', 'utf8'));
const w = (x: number) => Math.round(65536 / x) / 65536;
const rng = new Rng(42);
function poisson(l: number) { // Knuth for small, normal approx for large
  if (l > 50) { const u = Math.sqrt(-2 * Math.log((rng.next() + 1) / 4294967297)) * Math.cos(2 * Math.PI * rng.next() / 4294967296); return Math.max(0, Math.round(l + Math.sqrt(l) * u)); }
  let L = Math.exp(-l), k = 0, p = 1; do { k++; p *= (rng.next() + 1) / 4294967297; } while (p > L); return k - 1;
}
for (const opt of data.results) {
  const p = opt.params;
  const probs = [0, 1, 2, 3, 4, 5].map((s) => {
    const bb = w(p.bbSingle[s]) + w(p.bbCherry[s]);
    const rbc = w(p.rbCherry[s]);
    const rb = w(p.rbSingle[s]) + rbc;
    const ch = w(p.cherry[s]) + w(p.bbCherry[s]) + rbc;
    return [bb, rb, w(p.plum[s]), ch, rbc];
  });
  opt.judge = [];
  for (const G of [2000, 4000, 8000]) {
    let correctSide = 0, correctExact = 0; const T = 4000;
    for (let t = 0; t < T; t++) {
      const truth = t % 6;
      const counts = probs[truth].map((q) => poisson(q * G));
      const logp = probs.map((ps) => ps.reduce((a, q, i) => a + counts[i] * Math.log(q) - q * G, 0));
      const m = Math.max(...logp); const post = logp.map((l) => Math.exp(l - m)); const z = post.reduce((a, b) => a + b);
      const high = (post[3] + post[4] + post[5]) / z;
      if ((truth >= 3) === (high > 0.5)) correctSide++;
      if (post.indexOf(Math.max(...post)) === truth) correctExact++;
    }
    opt.judge.push({ games: G, side: correctSide / T, exact: correctExact / T });
    console.log(`${opt.key} ${G}G 高低を当てる ${(correctSide / T * 100).toFixed(0)}% 設定を当てる ${(correctExact / T * 100).toFixed(0)}%`);
  }
}
writeFileSync('out/m1-options.json', JSON.stringify(data, null, 1));
