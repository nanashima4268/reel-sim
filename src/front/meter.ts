/**
 * A count on the cabinet's 7-segment displays that moves one medal at a time, as the machine counts medals in and out
 * (docs/specs/cabinet.md, 表示器). Only what is shown is paced: the credit itself changes at once.
 */
export class Meter {
  private from: number;
  private to: number;
  private at = 0;
  private ms = 1;

  constructor(value = 0) {
    this.from = this.to = value;
  }

  get target() {
    return this.to;
  }

  /** show `value` at once */
  jump(value: number) {
    this.from = this.to = value;
  }

  /** count from `start` to `value`, the first step at `now`, then one every `ms` */
  count(start: number, value: number, ms: number, now: number) {
    this.from = start;
    this.to = value;
    this.ms = ms;
    this.at = now;
  }

  value(now: number) {
    const steps = Math.abs(this.to - this.from);
    if (!steps || now < this.at) return now < this.at ? this.from : this.to;
    const done = Math.min(steps, Math.floor((now - this.at) / this.ms) + 1);
    return this.from + Math.sign(this.to - this.from) * done;
  }

  counting(now: number) {
    return this.value(now) !== this.to;
  }
}
