/**
 * A count on the cabinet's 7-segment displays that moves one medal at a time, as the machine counts medals in and out
 * (docs/specs/cabinet.md, 表示器と BET ランプ). Only what is shown is paced: the credit itself changes at once.
 */
interface Run {
  from: number;
  to: number;
  /** when the first step shows */
  at: number;
  ms: number;
}

export class Meter {
  /** counts in order; the last one ends on the value to show */
  private runs: Run[];

  constructor(value = 0) {
    this.runs = [{ from: value, to: value, at: 0, ms: 1 }];
  }

  private get last() {
    return this.runs[this.runs.length - 1];
  }

  get target() {
    return this.last.to;
  }

  /** when the last count shows its last value */
  get end() {
    const r = this.last;
    return r.at + (Math.abs(r.to - r.from) - 1) * r.ms;
  }

  /** show `value` at once */
  jump(value: number) {
    this.runs = [{ from: value, to: value, at: 0, ms: 1 }];
  }

  /** count from `start` to `value`, the first step at `now`, then one every `ms` (drops counts in progress) */
  count(start: number, value: number, ms: number, now: number) {
    this.runs = [{ from: start, to: value, at: now, ms }];
  }

  /** count on to `value` after the counts in progress */
  then(value: number, ms: number, now: number) {
    this.runs.push({ from: this.target, to: value, at: Math.max(now, this.end + ms), ms });
  }

  value(now: number) {
    let shown = this.runs[0].from;
    for (const r of this.runs) {
      if (now < r.at) break;
      const steps = Math.abs(r.to - r.from);
      shown = r.from + Math.sign(r.to - r.from) * Math.min(steps, Math.floor((now - r.at) / r.ms) + 1);
    }
    return shown;
  }

  counting(now: number) {
    return this.value(now) !== this.target;
  }
}
