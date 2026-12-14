// Analytic machine rate for the "max" player, and plum probability solver.
import type { M1Params } from '../src/machines/m1.ts';

export function analyticRate(p: M1Params, s: number, plumX = p.plum[s]): { rate: number; roleRatio: number } {
  const w = (x: number) => Math.round(65536 / x) / 65536;
  const q = w(1.02);
  const bbP = w(p.bbSingle[s]) + w(p.bbCherry[s]);
  const rbP = w(p.rbSingle[s]) + w(p.rbCherry[s]);
  const chP = w(p.cherry[s]) + w(p.bbCherry[s]) + w(p.rbCherry[s]);
  const rpP = w(p.replay);
  const bbWins = Math.floor(p.bbEndWhenPaidOver / p.pays.JAC) + 1;
  const bbPay = bbWins * p.pays.JAC;
  const bbGames = bbWins / q;
  // RB: ends at rbWins wins or 12 games
  let rbPay = 0;
  let rbGames = 0;
  {
    // DP over games
    let dist = new Map<number, number>([[0, 1]]);
    for (let g = 1; g <= 12; g++) {
      const next = new Map<number, number>();
      for (const [wins, pr] of dist) {
        for (const [hit, ph] of [[1, q], [0, 1 - q]] as const) {
          const nw = wins + hit;
          const prob = pr * ph;
          if (nw >= p.rbWins || g === 12) {
            rbPay += prob * nw * p.pays.JAC;
            rbGames += prob * g;
          } else next.set(nw, (next.get(nw) ?? 0) + prob);
        }
      }
      dist = next;
    }
  }
  const inn = 3 * (1 - rpP) + bbP * bbGames * p.bonusBet + rbP * rbGames * p.bonusBet;
  const base = w(plumX) * p.pays.PL + chP * p.pays.CH + w(p.suika) * p.pays.SU + w(p.bell) * p.pays.BL;
  const bonus = bbP * bbPay + rbP * rbPay;
  return { rate: (base + bonus) / inn, roleRatio: bonus / (base + bonus) };
}

export function solvePlum(p: M1Params, s: number, target: number): number {
  let lo = 3, hi = 12;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (analyticRate(p, s, mid).rate > target) lo = mid; else hi = mid;
  }
  return Math.round(((lo + hi) / 2) * 1000) / 1000;
}
