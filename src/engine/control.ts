import { CompiledReels } from './reels.ts';
import { FIVE_LINES } from './types.ts';

export const MAX_SLIDE = 4;
const POS_STATES = 22 * 22 * 22; // each reel: position 0..20, or 21 = not stopped (supports up to 21 symbols)
const PREFIXES = 16; // (first stopped reel + 1) * 4 + (second stopped reel + 1)
const ILLEGAL = -1e9;

/** What has been worked out for one control case so far. */
interface CaseMemo {
  /** 0 = unknown, 1 = feasible, 2 = not */
  feasible: Int8Array;
  /** NaN = unknown */
  value: Float64Array;
  /** decided stop + 1 for every stop order, stopped positions and press (0 = unknown) */
  stops: Int8Array;
}

/** The six stop orders, as reel indices (0 left, 1 center, 2 right). */
export const ORDERS: readonly (readonly number[])[] = [
  [0, 1, 2],
  [0, 2, 1],
  [1, 0, 2],
  [1, 2, 0],
  [2, 0, 1],
  [2, 1, 0],
];

/** Index into ORDERS from the first and second stopped reels. */
export function orderIndex(first: number, second: number): number {
  const a = first === 0 ? 1 : 0; // smaller of the two other reels
  return first * 2 + (second === a ? 0 : 1);
}

/**
 * What the control may show and aims for, per stop order (index into ORDERS).
 * Order-independent cases have the same masks in all six slots and `ordered` = false.
 */
export interface ControlCase {
  key: string;
  ordered: boolean;
  allowed: number[];
  target: number[];
  /** ordered cases: which stop orders count as correct (for navigation and reports) */
  correct?: boolean[];
  /** compiled MachineSpec.shapes of the drawn entry */
  shapes?: { cells: [number, number, number[]][]; score: number }[];
}

export function plainCase(mask: number): ControlCase {
  return { key: `m${mask}`, ordered: false, allowed: Array(6).fill(mask), target: Array(6).fill(mask) };
}

/** Cursor of a game in progress: stopped positions plus the stop order so far. */
export interface StopState {
  pos: number[];
  first: number;
  second: number;
}

export function newStopState(): StopState {
  return { pos: [-1, -1, -1], first: -1, second: -1 };
}

export function pushStop(s: StopState, reel: number, pos: number): void {
  s.pos[reel] = pos;
  if (s.first < 0) s.first = reel;
  else if (s.second < 0) s.second = reel;
}

/**
 * Reel stop control.
 *
 * Hard rule: a role outside the case's `allowed` mask (for the stop order actually used) is never
 * displayed, and no bonus is displayed together with a win or a replay, whatever the remaining presses are (checked over every press position of every remaining
 * reel, in any stop order).
 * Soft goal: maximise the score of `target` roles completed, assuming the remaining presses are random.
 * For order-independent cases the remaining reels are assumed to be stopped left to right; for ordered
 * cases every remaining order is equally likely.
 */
export class ReelControl {
  private readonly memos = new Map<string, CaseMemo>();
  private lastCase: ControlCase | null = null;
  private lastMemo: CaseMemo | null = null;
  violations = 0;

  private readonly reels: CompiledReels;
  /** score per role index when that role is completed */
  private readonly roleScore: number[];
  /** bonus roles: never shown together with a win or a replay */
  private readonly bonusMask: number;
  /** リーチ目 as symbol ids per reel (-1 = any) on one active line */
  private readonly reach: number[][];
  /** inactive lines on which three alike should not stop (MachineSpec.avoidFakeLines) */
  private readonly fakeLines: number[][];

  constructor(reels: CompiledReels, roleScore: number[], bonusMask = 0, reach: number[][] = [], avoidFakeLines = false) {
    this.reach = reach;
    this.fakeLines = avoidFakeLines ? FIVE_LINES.filter((l) => !reels.lines.some((x) => x.join() === l.join())) : [];
    this.reels = reels;
    this.roleScore = roleScore;
    this.bonusMask = bonusMask;
    if (reels.n > 21 || reels.reelCount !== 3) throw new Error('control supports 3 reels of up to 21 symbols');
  }

  private memo(c: ControlCase): CaseMemo {
    if (c === this.lastCase) return this.lastMemo!;
    let m = this.memos.get(c.key);
    if (!m) {
      const size = c.ordered ? POS_STATES * PREFIXES : POS_STATES;
      const n = this.reels.n;
      m = { feasible: new Int8Array(size), value: new Float64Array(size).fill(NaN), stops: new Int8Array(3 * n + 9 * n ** 2 + 6 * n ** 3) };
      this.memos.set(c.key, m);
    }
    this.lastCase = c;
    this.lastMemo = m;
    return m;
  }

  /** index into CaseMemo.stops: first stops, then second stops, then third stops */
  private stopIndex(s: StopState, reel: number, press: number): number {
    const n = this.reels.n;
    if (s.first < 0) return reel * n + press;
    if (s.second < 0) return 3 * n + ((s.first * 3 + reel) * n + s.pos[s.first]) * n + press;
    return 3 * n + 9 * n * n + ((orderIndex(s.first, s.second) * n + s.pos[s.first]) * n + s.pos[s.second]) * n + press;
  }

  private key(c: ControlCase, p: Int8Array, f: number, s: number): number {
    const k = (p[0] + 1) * 484 + (p[1] + 1) * 22 + (p[2] + 1);
    return c.ordered ? k * PREFIXES + (f + 1) * 4 + (s + 1) : k;
  }

  /**
   * A result that must not be shown: a role that was not won, or a bonus together with a win or replay
   * (技術上の規格解釈基準 2024-08-23, 別表第5 (1)ロ(ニ)).
   */
  private illegal(p: ArrayLike<number>, done: number, allowed: number): boolean {
    if ((done & ~allowed) !== 0 || ((done & this.bonusMask) !== 0 && (done & ~this.bonusMask) !== 0)) return true;
    // a リーチ目 counts only when nothing lines up, so it never costs a win
    return this.reach.length > 0 && done === 0 && (allowed & this.bonusMask) === 0 && this.isReach(p);
  }

  /** the stopped reels show a リーチ目 */
  isReach(p: ArrayLike<number>): boolean {
    for (const f of this.reach)
      for (const line of this.reels.lines) if (f.every((id, r) => id < 0 || this.reels.symbolAt(r, p[r], line[r]) === id)) return true;
    return false;
  }

  /** inactive lines showing three alike */
  fakes(p: ArrayLike<number>): number {
    let n = 0;
    for (const l of this.fakeLines) {
      const a = this.reels.symbolAt(0, p[0], l[0]);
      if (a === this.reels.symbolAt(1, p[1], l[1]) && a === this.reels.symbolAt(2, p[2], l[2])) n++;
    }
    return n;
  }

  private slot(c: ControlCase, f: number, s: number): number {
    return c.ordered ? orderIndex(f, s) : 0;
  }

  feasible(c: ControlCase, p: Int8Array, f: number, s: number): boolean {
    const memo = this.memo(c).feasible;
    const k = this.key(c, p, f, s);
    if (memo[k] !== 0) return memo[k] === 1;
    let ok = true;
    if (p[0] >= 0 && p[1] >= 0 && p[2] >= 0) {
      ok = !this.illegal(p, this.reels.completed(p), c.allowed[this.slot(c, f, s)]);
    } else {
      const n = this.reels.n;
      outer: for (let r = 0; r < 3; r++) {
        if (p[r] >= 0) continue;
        const nf = f < 0 ? r : f;
        const ns = f < 0 ? -1 : s < 0 ? r : s;
        for (let press = 0; press < n; press++) {
          let any = false;
          for (let sl = 0; sl <= MAX_SLIDE && !any; sl++) {
            p[r] = (press - sl + n) % n;
            any = this.feasible(c, p, nf, ns);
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

  private value(c: ControlCase, p: Int8Array, f: number, s: number): number {
    const memo = this.memo(c).value;
    const k = this.key(c, p, f, s);
    const cached = memo[k];
    if (!Number.isNaN(cached)) return cached;
    let v: number;
    if (p[0] >= 0 && p[1] >= 0 && p[2] >= 0) {
      const slot = this.slot(c, f, s);
      const done = this.reels.completed(p);
      if (this.illegal(p, done, c.allowed[slot])) v = ILLEGAL;
      else {
        v = 0;
        const got = done & c.target[slot];
        for (let i = 0; i < this.roleScore.length; i++) if (got & (1 << i)) v += this.roleScore[i];
        for (const s of c.shapes ?? []) if (s.cells.every(([r, row, ids]) => ids.includes(this.reels.symbolAt(r, p[r], row)))) v += s.score;
        v -= this.fakes(p); // role scores are 100 and up, so this only chooses between equal stops
      }
    } else {
      const n = this.reels.n;
      const next = c.ordered ? [0, 1, 2].filter((r) => p[r] < 0) : [p[0] < 0 ? 0 : p[1] < 0 ? 1 : 2];
      let sum = 0;
      for (const r of next) {
        const nf = f < 0 ? r : f;
        const ns = f < 0 ? -1 : s < 0 ? r : s;
        for (let press = 0; press < n; press++) sum += this.bestChild(c, p, nf, ns, r, press).value;
      }
      v = sum / (n * next.length);
    }
    memo[k] = v;
    return v;
  }

  /** f, s: the stop order after `reel` has stopped */
  private bestChild(c: ControlCase, p: Int8Array, f: number, s: number, reel: number, press: number) {
    const n = this.reels.n;
    let best = -1;
    let bestValue = ILLEGAL;
    for (let sl = 0; sl <= MAX_SLIDE; sl++) {
      p[reel] = (press - sl + n) % n;
      if (!this.feasible(c, p, f, s)) continue;
      const v = this.value(c, p, f, s);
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
   * `state` holds the reels already stopped and their order; it is not modified.
   */
  decide(c: ControlCase, state: StopState, reel: number, press: number): number {
    const inRange = press >= 0 && press < this.reels.n;
    const stops = this.memo(c).stops;
    const at = inRange ? this.stopIndex(state, reel, press) : -1;
    if (inRange && stops[at] > 0) return stops[at] - 1;
    const p = Int8Array.from(state.pos);
    p[reel] = -1;
    const f = state.first < 0 ? reel : state.first;
    const s = state.first < 0 ? -1 : state.second < 0 ? reel : state.second;
    const { pos } = this.bestChild(c, p, f, s, reel, press);
    if (pos < 0) {
      this.violations++;
      return press;
    }
    if (inRange) stops[at] = pos + 1;
    return pos;
  }
}
