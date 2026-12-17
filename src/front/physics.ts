/**
 * Reel kinematics, in motor steps (time in ms).
 *
 * Basis (approximations, all tunable):
 * - 1-2 phase excitation, 504 half-steps per revolution, 24 per symbol on a 21-symbol reel (JP2005118263A alt. embodiment)
 * - constant speed 80 rpm (rule: <= 80 rpm; JP2005118263A pulse period 1.877 ms at 400 pulses/rev)
 * - stop: slide to the decided symbol at full speed, then all-phase excitation brake with a short damped ring
 *   (JP6480808B2, JP2005118263A). Rule: stopped within 190 ms of the button.
 * - start: filmed machines (docs/research/reel-motion.md) reach full speed in about 50 ms, overshoot it by 10-35 %
 *   and settle within 100-250 ms; the stop rebound is 0.01-0.04 of a symbol.
 */
export interface ReelPhysics {
  stepsPerRev: number;
  symbols: number;
  rpm: number;
  /** ms from lever to full speed (linear ramp) */
  accelMs: number;
  /** speed above full just after the ramp, as a fraction, decaying with `overshootMs` */
  overshoot: number;
  overshootMs: number;
  /** steps of constant deceleration before the brake engages (0 = brake from full speed) */
  decelSteps: number;
  /** damped ring after the brake: amplitude in steps, decay and period in ms */
  ringSteps: number;
  ringDecayMs: number;
  ringPeriodMs: number;
  /** speed multiplier for the practice mode (1 = regulation speed) */
  practiceSpeed: number;
}

export const DEFAULT_PHYSICS: ReelPhysics = {
  stepsPerRev: 504,
  symbols: 21,
  rpm: 80,
  accelMs: 50,
  overshoot: 0.2,
  overshootMs: 40,
  decelSteps: 7,
  ringSteps: 1,
  ringDecayMs: 15,
  ringPeriodMs: 40,
  practiceSpeed: 1,
};

/**
 * Physics of a reel with `n` symbols. 20 symbols: 400 half-steps, so that a symbol is a whole number of steps, and
 * (JP2005118263A) braking from full speed: the wider symbols leave no time to slow down within 190 ms.
 */
export const physicsFor = (n: number): ReelPhysics =>
  n === 20 ? { ...DEFAULT_PHYSICS, stepsPerRev: 400, symbols: 20, decelSteps: 1, ringSteps: 0.85 } : { ...DEFAULT_PHYSICS, symbols: n };

/** ms from the button to rest when the reel slides 4 symbols after a press just past a symbol (rule: within 190) */
export const worstStopMs = (p: ReelPhysics): number => (5 * (p.stepsPerRev / p.symbols) + p.decelSteps) / ((p.rpm / 60000) * p.stepsPerRev);

type Phase = 'stopped' | 'spinning' | 'stopping';

export class ReelMotion {
  phase: Phase = 'stopped';
  /** steps at the last rest position */
  private rest = 0;
  private startT = 0;
  private stopT = 0; // time the brake engages
  private target = 0;
  private decelFrom = 0; // position where deceleration starts
  private decelT = 0; // time deceleration starts
  readonly p: ReelPhysics;
  readonly stepsPerSymbol: number;

  constructor(p: ReelPhysics, initialCenterSlot: number) {
    this.p = p;
    this.stepsPerSymbol = p.stepsPerRev / p.symbols;
    this.rest = initialCenterSlot * this.stepsPerSymbol;
  }

  /** steps per ms at constant speed */
  get v(): number {
    return ((this.p.rpm * this.p.practiceSpeed) / 60000) * this.p.stepsPerRev;
  }

  start(t: number) {
    this.phase = 'spinning';
    this.startT = t;
  }

  /** ms from the start until the speed has settled (the overshoot within 2 %): stops are taken from then */
  get settleMs(): number {
    return this.p.accelMs + (this.p.overshoot > 0 ? this.p.overshootMs * Math.log(this.p.overshoot / 0.02) : 0);
  }

  isConstant(t: number): boolean {
    return this.phase === 'spinning' && t - this.startT >= this.settleMs;
  }

  /** continuous (unquantized) position while running */
  private running(t: number): number {
    const dt = Math.max(0, t - this.startT);
    const a = this.p.accelMs;
    if (dt < a) return this.rest + (this.v * dt * dt) / (2 * a);
    const { overshoot: o, overshootMs: tau } = this.p;
    return this.rest + (this.v * a) / 2 + this.v * (dt - a) + this.v * o * tau * (1 - Math.exp(-(dt - a) / tau));
  }

  /** The slot that will be centered at the next symbol boundary when pressed at time t. */
  pressSlot(t: number): number {
    const s = this.running(t);
    const k = Math.ceil(s / this.stepsPerSymbol - 1e-9);
    return ((k % this.p.symbols) + this.p.symbols) % this.p.symbols;
  }

  /** Stop `slide` symbols after the press slot. Returns the time the reel comes to rest (before the ring). */
  stop(t: number, slide: number): number {
    const s = this.running(t);
    const k = Math.ceil(s / this.stepsPerSymbol - 1e-9) + slide;
    this.target = k * this.stepsPerSymbol;
    const d = Math.min(this.p.decelSteps, this.target - s);
    this.decelFrom = this.target - d;
    this.decelT = t + (this.decelFrom - s) / this.v;
    this.stopT = this.decelT + (d > 0 ? (2 * d) / this.v : 0);
    this.phase = 'stopping';
    return this.stopT;
  }

  /** Displayed position in steps (quantized to whole motor steps while moving). */
  position(t: number): number {
    if (this.phase === 'stopped') return this.rest;
    if (this.phase === 'spinning' || t < this.decelT) return Math.floor(this.running(t));
    if (t < this.stopT) {
      const d = this.target - this.decelFrom;
      const tau = t - this.decelT;
      return Math.floor(this.decelFrom + this.v * tau - ((this.v * this.v) / (4 * d)) * tau * tau);
    }
    const dt = t - this.stopT;
    const ring = this.p.ringSteps * Math.exp(-dt / this.p.ringDecayMs) * Math.sin((2 * Math.PI * dt) / this.p.ringPeriodMs);
    if (dt > this.p.ringDecayMs * 8) {
      this.phase = 'stopped';
      this.rest = this.target % this.p.stepsPerRev;
      return this.rest;
    }
    return this.target + ring;
  }

  /** put the reel at rest on a slot (used when restoring a saved session) */
  setRestSlot(slot: number) {
    this.phase = 'stopped';
    this.rest = slot * this.stepsPerSymbol;
  }

  /** slot (0..symbols-1) currently centered when at rest */
  restSlot(): number {
    return Math.round(this.rest / this.stepsPerSymbol) % this.p.symbols;
  }
}

/** Engine symbol index <-> texture slot. The texture is drawn in reverse so that motion moves symbols downward. */
export const slotToIndex = (slot: number, n: number) => (n - (slot % n)) % n;
export const indexToSlot = (index: number, n: number) => (n - (index % n)) % n;
