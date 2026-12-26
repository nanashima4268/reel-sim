import { Rng } from '../rng.ts';
import { type Draw, type Foresight, TICKS } from './game.ts';
import { type Look, type Omen, Omens, type OmenTable } from './omen.ts';

/**
 * What the LCD shows of a draw: which figures stop, and when. It has a stream of its own and never tells the draw's
 * outcome before its end: a draw with two equal figures looks the same, whether it wins or not, until the last one stops.
 */
export const FIGURES = 8;

export interface Spin {
  /** left, middle, right: 1 to 8 */
  figures: [number, number, number];
  /** when each comes to rest, ms after the start */
  stops: [number, number, number];
  /** length of the draw, ms */
  ms: number;
  /** left and right are equal, and the middle one is awaited */
  reach: boolean;
  /** the warning before a held ball, and the balls that change their look in this draw */
  omen: Omen;
}
export const QUIET: Omen = { step: 0, fails: false, at: 0, changes: [] };

const wrap = (n: number) => ((n - 1 + FIGURES) % FIGURES) + 1;

export class PachiShow {
  private readonly rng: Rng;
  private readonly omens: Omens;
  constructor(table: OmenTable, seed: number, state?: ReturnType<PachiShow['save']>) {
    this.rng = state ? Rng.from(state.rng) : new Rng(seed ^ 0x3c6ef372);
    this.omens = new Omens(table, seed, state?.omens);
  }

  save() {
    return { rng: this.rng.words(), omens: this.omens.save() };
  }

  /** a ball is held for special draw 1: the look it comes in with */
  hold(f: Foresight | null): Look {
    return this.omens.hold(f);
  }
  /** a warning goes on into the next draws */
  get warned(): boolean {
    return this.omens.waiting.some((w) => w.steps.some((s) => s !== 0));
  }
  /** a win: nothing is foretold of the balls that wait */
  won(): void {
    this.omens.clear();
  }

  start(draw: Draw): Spin {
    return { ...this.figures(draw), omen: draw.special === 1 ? this.omens.start((draw.ticks / TICKS) * 1000) : QUIET };
  }

  private figures(draw: Draw): Omit<Spin, 'omen'> {
    // the same count of numbers for every draw
    const [a, b, c] = [this.rng.next(), this.rng.next(), this.rng.next()];
    const ms = (draw.ticks / TICKS) * 1000;
    const reach = draw.outcome !== 'miss' || /reach|super/i.test(draw.pattern);
    const left = 1 + (a % FIGURES);
    if (reach) {
      const middle = draw.outcome === 'miss' ? wrap(left + (b & 1 ? 1 : -1)) : left;
      // left and right come to rest as in an ordinary draw (provisional times)
      const first = Math.min(3500, ms * 0.25);
      return { figures: [left, middle, left], stops: [first, ms - 700, first + Math.min(900, ms * 0.12)], ms, reach };
    }
    const right = wrap(left + 1 + (b % (FIGURES - 1)));
    const middle = 1 + (c % FIGURES);
    // Measured on one machine with full holds: all three together, 0.7 s after they start (docs/research/pachinko-cabinet.md).
    if (ms <= 3000) {
      const at = Math.min(700, ms * 0.9);
      return { figures: [left, middle, right], stops: [at, at, at], ms, reach };
    }
    return { figures: [left, middle, right], stops: [ms - 2300, ms - 700, ms - 1500], ms, reach };
  }
}
