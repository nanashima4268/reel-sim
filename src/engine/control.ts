import { CompiledReels } from './reels.ts';

export const MAX_SLIDE = 4;
const STATES = 22 * 22 * 22; // each reel: position 0..20, or 21 = not stopped (supports up to 21 symbols)
const ILLEGAL = -1e9;

/**
 * Reel stop control.
 *
 * Hard rule: a role outside `allowed` is never displayed, whatever the remaining presses are
 * (checked over every press position of every remaining reel, in any stop order).
 * Soft goal: maximise the score of `target` roles completed, assuming the remaining presses are random.
 */
export class ReelControl {
  private readonly feasibleMemo = new Map<number, Int8Array>();
  private readonly valueMemo = new Map<string, Float64Array>();
  violations = 0;

  private readonly reels: CompiledReels;
  /** score per role index when that role is completed */
  private readonly roleScore: number[];

  constructor(reels: CompiledReels, roleScore: number[]) {
    this.reels = reels;
    this.roleScore = roleScore;
    if (reels.n > 21 || reels.reelCount !== 3) throw new Error('control supports 3 reels of up to 21 symbols');
  }

  private key(p: Int8Array): number {
    return (p[0] + 1) * 484 + (p[1] + 1) * 22 + (p[2] + 1);
  }

  private decode(p: Int8Array): number[] {
    return [p[0], p[1], p[2]];
  }

  feasible(allowed: number, p: Int8Array): boolean {
    let memo = this.feasibleMemo.get(allowed);
    if (!memo) {
      memo = new Int8Array(STATES);
      this.feasibleMemo.set(allowed, memo);
    }
    const k = this.key(p);
    if (memo[k] !== 0) return memo[k] === 1;
    let ok = true;
    if (p[0] >= 0 && p[1] >= 0 && p[2] >= 0) {
      ok = (this.reels.completed(this.decode(p)) & ~allowed) === 0;
    } else {
      const n = this.reels.n;
      outer: for (let r = 0; r < 3; r++) {
        if (p[r] >= 0) continue;
        for (let press = 0; press < n; press++) {
          let any = false;
          for (let s = 0; s <= MAX_SLIDE && !any; s++) {
            p[r] = (press - s + n) % n;
            any = this.feasible(allowed, p);
          }
          p[r] = -1;
          if (!any) {
            ok = false;
            break outer;
          }
        }
      }
    }
    memo[k] = ok ? 1 : 2;
    return ok;
  }

  private value(allowed: number, target: number, p: Int8Array): number {
    const mk = `${allowed}:${target}`;
    let memo = this.valueMemo.get(mk);
    if (!memo) {
      memo = new Float64Array(STATES).fill(NaN);
      this.valueMemo.set(mk, memo);
    }
    const k = this.key(p);
    const cached = memo[k];
    if (!Number.isNaN(cached)) return cached;
    let v: number;
    const r = p[0] < 0 ? 0 : p[1] < 0 ? 1 : p[2] < 0 ? 2 : -1;
    if (r === -1) {
      const done = this.reels.completed(this.decode(p));
      if (done & ~allowed) v = ILLEGAL;
      else {
        v = 0;
        const got = done & target;
        for (let i = 0; i < this.roleScore.length; i++) if (got & (1 << i)) v += this.roleScore[i];
      }
    } else {
      const n = this.reels.n;
      let sum = 0;
      for (let press = 0; press < n; press++) {
        sum += this.bestChild(allowed, target, p, r, press).value;
      }
      v = sum / n;
    }
    memo[k] = v;
    return v;
  }

  private bestChild(allowed: number, target: number, p: Int8Array, reel: number, press: number) {
    const n = this.reels.n;
    let best = -1;
    let bestValue = ILLEGAL;
    for (let s = 0; s <= MAX_SLIDE; s++) {
      p[reel] = (press - s + n) % n;
      if (!this.feasible(allowed, p)) continue;
      const v = this.value(allowed, target, p);
      if (v > bestValue) {
        bestValue = v;
        best = p[reel];
      }
    }
    p[reel] = -1;
    return { pos: best, value: bestValue };
  }

  /**
   * Decide where `reel` stops when pressed at `press` (the center position at the moment of the press).
   * `stopped` holds the positions of reels already stopped (-1 if not).
   */
  decide(allowed: number, target: number, stopped: ArrayLike<number>, reel: number, press: number): number {
    const p = Int8Array.from(stopped);
    p[reel] = -1;
    const { pos } = this.bestChild(allowed, target, p, reel, press);
    if (pos < 0) {
      this.violations++;
      return press;
    }
    return pos;
  }
}
