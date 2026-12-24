import { Rng } from '../rng.ts';
import { type Draw, TICKS } from './game.ts';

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
}

const wrap = (n: number) => ((n - 1 + FIGURES) % FIGURES) + 1;

export class PachiShow {
  private readonly rng: Rng;
  constructor(seed: number, state?: number[]) {
    this.rng = state ? Rng.from(state) : new Rng(seed ^ 0x3c6ef372);
  }

  save(): number[] {
    return this.rng.words();
  }

  start(draw: Draw): Spin {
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
