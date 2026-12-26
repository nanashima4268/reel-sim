/**
 * Keeps the reels smooth when the device can't draw everything in time, mostly because it got hot.
 * Judges each spin by its late frames and moves one step down or up between games, never during one:
 * changing the resolution itself costs a frame. Thresholds are design values (docs/research/rendering.md).
 */
export interface Quality {
  /** ms between pictures of the machine's LCD */
  lcdMs: number;
  lcdScale: number;
  /** upper limit of canvas pixels per CSS pixel */
  density: number;
}
/** what changes the look least comes first */
export const STEPS: readonly Quality[] = [
  { lcdMs: 16, lcdScale: 1, density: 2 },
  { lcdMs: 33, lcdScale: 0.75, density: 2 },
  { lcdMs: 33, lcdScale: 0.75, density: 1.5 },
  { lcdMs: 33, lcdScale: 0.75, density: 1.25 },
];

const MIN_FRAMES = 30;

export class Pace {
  step = 0;
  /** the display's own interval, as far as seen: a 60 Hz screen must not count as slow */
  private period = Infinity;
  private last = 0;
  private recent: number[] = [];
  private spin: number[] = [];
  private bad = 0;
  private good = 0;
  /** smooth spins wanted before trying the finer picture again; doubles when that fails */
  private patience = 20;
  private sinceUp = Infinity;
  private readonly lowest: number;

  /** `steps`: how many there are to move over */
  constructor(steps = STEPS.length) {
    this.lowest = steps - 1;
  }

  /**
   * Time the empty display before anything is drawn. A phone that starts out hot may never reach its
   * own rate in play, and would pass for a 60 Hz one. False when the frames came too unevenly to tell.
   */
  async probe(frames = 12): Promise<boolean> {
    const gaps: number[] = [];
    let last = 0;
    for (let i = 0; i <= frames && !document.hidden; i++) {
      const t = await new Promise<number>(requestAnimationFrame);
      if (last) gaps.push(t - last);
      last = t;
    }
    this.display(gaps);
    const sorted = gaps.sort((a, b) => a - b);
    return gaps.length >= 8 && sorted[Math.floor((2 * gaps.length) / 3)] - sorted[Math.floor(gaps.length / 6)] < 2;
  }
  display(gaps: number[]) {
    if (gaps.length < 8) return;
    const sorted = [...gaps].sort((a, b) => a - b);
    // under one frame at 200 Hz is catching up, not a display
    this.period = Math.min(this.period, Math.max(5, sorted[Math.floor(sorted.length / 3)]));
  }

  /** ms between two frames of the display, as far as known */
  get interval() {
    return Math.min(this.period, 1000 / 60);
  }

  frame(t: number, spinning: boolean) {
    const gap = t - this.last;
    this.last = t;
    // a hidden page or a dialog, not slow drawing
    if (gap <= 0 || gap > 250) return;
    this.recent.push(gap);
    if (this.recent.length === 60) {
      this.recent.sort((a, b) => a - b);
      this.period = Math.min(this.period, this.recent[6]);
      this.recent = [];
    }
    if (spinning) this.spin.push(gap);
  }

  /** call at the lever: settles the step for the coming game */
  lever(): number {
    const spin = this.spin;
    this.spin = [];
    if (spin.length < MIN_FRAMES || this.period === Infinity) return this.step;
    const late = spin.filter((g) => g > this.period * 1.5).length / spin.length;
    this.sinceUp++;
    // mostly late: no need to see it twice
    this.bad = late > 0.12 ? this.bad + (late > 0.5 ? 2 : 1) : 0;
    this.good = late < 0.03 ? this.good + 1 : 0;
    if (this.bad >= 2 && this.step < this.lowest) {
      if (this.sinceUp <= 5) this.patience = Math.min(160, this.patience * 2);
      this.step++;
      this.bad = this.good = 0;
    } else if (this.good >= this.patience && this.step > 0) {
      this.step--;
      this.sinceUp = this.good = 0;
    }
    return this.step;
  }
}
