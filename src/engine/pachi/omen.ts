import { Rng } from '../rng.ts';
import type { Foresight } from './game.ts';

/**
 * Look-ahead (先読み): what the held balls' looks and the warnings before their draws are to be. As on real machines, the main
 * board tells this part what a ball is worth when it goes in, and this part alone; it answers with looks only, and the LCD, the
 * lamps and the sound are given nothing else. Every look a winning ball can get, a losing one can get too, but the rainbow
 * (docs/decisions/0045-aurora-omens.md): a look raises the expectation and tells no result. It has a stream of its own.
 */

/** looks of a held ball, by rising expectation */
export const LOOKS = ['plain', 'blink', 'blue', 'green', 'red', 'gold', 'rainbow'] as const;
export type Look = number;
export const RED = LOOKS.indexOf('red');

/** what a ball is worth, as far as it is settled when it goes in */
export type Worth = 'win' | 'super' | 'reach' | 'none';
export interface OmenTable {
  /** out of the sum: the last look a ball reaches, in the order of LOOKS */
  looks: Record<Worth, number[]>;
  /** share of balls with a warning before them, of those that can have one */
  warned: Record<Worth, number>;
  /** share of the warnings that go all the way to full ahead */
  whole: Record<Worth, number>;
}

/** a change of one ball's look during a draw. `place`: 0 the ball being drawn, 1 the next one, and so on */
export interface Change {
  place: number;
  from: Look;
  to: Look;
  /** `shift`: while the balls move up. `act`: later in the draw, made by somebody on the screen */
  how: 'shift' | 'act';
  /** when the new look is there, ms after the draw's start */
  at: number;
}
export interface Omen {
  /** the warning's step in this draw: 1 slow, 2 half, 3 full ahead; 0 none */
  step: number;
  /** the lever falls back instead of going on to full ahead */
  fails: boolean;
  /** when the warning's picture comes, ms after the draw's start */
  at: number;
  changes: Change[];
}
export interface Waiting {
  worth: Worth;
  /** its look now, and what is still to come: one entry for each draw that starts while it waits, its own last */
  look: Look;
  path: Look[];
  /** likewise the steps of the warning before it */
  steps: number[];
}

/** a warning has three steps at most, and ends with the third */
const STEPS = 3;
/** a draw shorter than this has no room for full ahead, nor for two pictures (ms) */
export const ROOM = 6500;
/**
 * The warning's picture, ms from its start: the pointer strikes and stands on the new order; at full ahead then the sheet of ice,
 * the ship's blows against it, and she comes through. Screen, lamps and sound all go by these.
 */
export const BEATS = { strike: 520, struck: 630, ice: 1700, blows: [1780, 2090, 2350], through: 2460 };
/** how long the picture of a step lasts, and that of full ahead (ms) */
export const LONG = [0, 1900, 1900, 4300];
/** the captain comes this long before the lantern changes, by whom she has it lit (ms) */
export const CALL = 900;

export class Omens {
  private readonly table: OmenTable;
  private readonly rng: Rng;
  waiting: Waiting[];
  constructor(table: OmenTable, seed: number, state?: { rng: number[]; waiting: Waiting[] }) {
    this.table = table;
    this.rng = state ? Rng.from(state.rng) : new Rng(seed ^ 0x1f83d9ab);
    this.waiting = state ? structuredClone(state.waiting) : [];
  }
  save() {
    return { rng: this.rng.words(), waiting: structuredClone(this.waiting) };
  }

  private share = () => this.rng.next() / 4294967296;

  /** a ball is held: its look as it comes in. `f`: null where nothing may be foretold (right-hand play, during a win) */
  hold(f: Foresight | null): Look {
    // the same count of numbers for every ball
    const [a, b, c, d] = [this.share(), this.share(), this.share(), this.share()];
    const worth: Worth = !f ? 'none' : f.outcome !== 'miss' ? 'win' : f.sure;
    const before = this.waiting;
    let last = 0;
    if (f) {
      const list = this.table.looks[worth];
      let r = a * list.reduce((s, w) => s + w, 0);
      last = list.findIndex((w) => (r -= w) < 0);
    }
    // when it changes: as it comes in, as it moves up, or on the stand. The rule does not ask what the ball is worth
    const draws = before.length + 1;
    const first = last === 0 ? 0 : b < 0.35 ? last : b < 0.6 ? Math.min(1, last) : 0;
    const path = Array.from({ length: draws }, () => first);
    if (first < last) {
      // the last change comes on the stand more often than not; a middle one may come before it
      const at = c < 0.55 ? draws - 1 : Math.floor(((c - 0.55) / 0.45) * draws);
      for (let i = at; i < draws; i++) path[i] = last;
      const middle = first + 1 + Math.floor(d * (last - first));
      if (at > 0 && middle < last && middle > first) for (let i = Math.floor(((d * 97) % 1) * at); i < at; i++) path[i] = middle;
    }
    // a warning runs through the draws before its ball, so those must be worth nothing and have none themselves
    const steps = Array.from({ length: draws }, () => 0);
    const free = f && before.length > 0 && before.every((w) => w.worth === 'none' && w.steps.every((s) => !s) && w.look <= 1 && w.path.every((l) => l <= 1));
    const e = this.share();
    const g = this.share();
    if (free && e < this.table.warned[worth]) {
      const whole = g < this.table.whole[worth];
      for (let i = Math.max(0, draws - STEPS); i < draws; i++) steps[i] = STEPS - (draws - 1 - i);
      if (!whole) steps[draws - 1] = -STEPS;
    }
    before.push({ worth, look: first, path, steps });
    return first;
  }

  /** the next draw starts, `ms` long: the foremost ball goes on the stand */
  start(ms: number): Omen {
    const list = this.waiting, room = ms >= ROOM;
    const omen: Omen = { step: 0, fails: false, at: 0, changes: [] };
    list.forEach((w) => {
      const step = w.steps.shift() ?? 0;
      if (step) (omen.step = Math.abs(step)), (omen.fails = step < 0 || (step === STEPS && !room));
    });
    // in a short draw the figures are let come to rest first; in a long one they run meanwhile
    if (omen.step) omen.at = room ? 500 : 780;
    let acted = false;
    list.forEach((w, place) => {
      const to = w.path.shift() ?? w.look;
      if (to !== w.look) {
        // somebody makes it on the screen if it is a great step, there is time, and nobody else does
        const act = (to >= RED || w.look > 1) && !acted && (room || !omen.step);
        acted ||= act;
        omen.changes.push({ place, from: w.look, to, how: act ? 'act' : 'shift', at: !act ? 440 : !room ? 1750 : omen.step ? omen.at + LONG[omen.fails ? 1 : omen.step] + 1500 : 2400 });
      }
      w.look = to;
    });
    list.shift();
    return omen;
  }

  /** a win: what waits is not told about any more */
  clear(): void {
    for (const w of this.waiting) (w.look = 0), w.path.fill(0), w.steps.fill(0);
  }
}
