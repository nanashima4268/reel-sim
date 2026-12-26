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
  private readonly exact: boolean;

  /**
   * `steps`: how many there are to move over. `exact`: Safari tells the time in whole ms and frames that catch up come early; without
   * it 120 Hz pass for 165, and an iPhone in time ends at the coarsest picture. The slot machines were tuned that way (Issue #127)
   */
  constructor(steps = STEPS.length, exact = false) {
    this.lowest = steps - 1;
    this.exact = exact;
  }

  /**
   * Time the empty display before anything is drawn. A phone that starts out hot may never reach its
   * own rate in play, and would pass for a 60 Hz one. False when the frames came too unevenly to tell, as while shaders are
   * built: `exact` does not use them then, unless there will be no other chance (`last`).
   */
  async probe(last = false, frames = 12): Promise<boolean> {
    const gaps: number[] = [];
    let before = 0;
    for (let i = 0; i <= frames && !document.hidden; i++) {
      const t = await new Promise<number>(requestAnimationFrame);
      if (before) gaps.push(t - before);
      before = t;
    }
    const sorted = [...gaps].sort((a, b) => a - b);
    const even = gaps.length >= 8 && sorted[Math.floor((2 * gaps.length) / 3)] - sorted[Math.floor(gaps.length / 6)] < 2;
    if (even || last || !this.exact) this.display(gaps);
    return even;
  }
  display(gaps: number[]) {
    if (!this.exact) {
      if (gaps.length < 8) return;
      const sorted = [...gaps].sort((a, b) => a - b);
      this.period = Math.min(this.period, Math.max(5, sorted[Math.floor(sorted.length / 3)]));
      return;
    }
    // under one frame at 200 Hz is catching up, not a display
    const sorted = gaps.filter((g) => g >= 5).sort((a, b) => a - b), usual = sorted[Math.floor(sorted.length / 3)];
    if (gaps.length < 8 || !sorted.length) return;
    // Safari tells the time in whole ms: the mean of those that belong to one frame
    const one = sorted.filter((g) => Math.abs(g - usual) < usual * 0.35);
    this.period = Math.min(this.period, one.reduce((s, g) => s + g, 0) / one.length);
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
    if (this.recent.length === 60 && !this.exact) {
      this.recent.sort((a, b) => a - b);
      this.period = Math.min(this.period, this.recent[6]);
      this.recent = [];
    } else if (this.recent.length === 60) {
      // a frame that comes late is followed by a short gap, so two are taken together; only a display of another rate counts
      const two = this.recent.slice(1).map((g, i) => (g + this.recent[i]) / 2).sort((a, b) => a - b)[6];
      if (two < this.period * 0.75) this.period = two;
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
