import { TICKS } from './game.ts';

/**
 * The player's balls: the two trays, what is still to be paid, what fell through the drain to be counted, and the card.
 * Only numbers, so a day can be tested fast; the balls seen in the trays (src/front/pachi/tray-balls.ts) follow them.
 */
export const PURSE = {
  /** balls the trays hold: a full upper tray sends the next ones to the lower */
  upper: 220,
  lower: 400,
  /** one press of the lending button, balls and yen */
  lend: 125,
  price: 500,
  /** ticks between two balls paid, let down from the upper tray, and gone through the drain */
  pay: 0.08 * TICKS,
  purge: 0.06 * TICKS,
  drain: 0.028 * TICKS,
  /** ticks a ball needs from the mouth or the hand to the launcher */
  roll: 1.6 * TICKS,
  /** what two hands lift from the lower tray at a time */
  scoop: 60,
};

export type Way = 'pay' | 'foul' | 'purge';
export type PurseEvent = { t: 'drop'; to: 'upper' | 'lower'; way: Way } | { t: 'drained' } | { t: 'full'; on: boolean };
export interface PurseState {
  upper: number;
  lower: number;
  /** still to be paid */
  due: number;
  /** of those, lent and not won: the lending button waits for them */
  lent: number;
  counted: number;
  /** yen left on the card, null without one */
  card: number | null;
  /** the drain of the lower tray stays open once slid; the upper tray's key is held down */
  drain: boolean;
  purge: boolean;
  full: boolean;
  wait: { pay: number; purge: number; drain: number };
  /** ticks until each of the last balls put into the upper tray has rolled to the launcher */
  rolling: number[];
}

export class Purse {
  s: PurseState;
  constructor(state?: PurseState) {
    this.s = state
      ? structuredClone(state)
      : { upper: 0, lower: 0, due: 0, lent: 0, counted: 0, card: null, drain: false, purge: false, full: false, wait: { pay: 0, purge: 0, drain: 0 }, rolling: [] };
  }
  save(): PurseState {
    return structuredClone(this.s);
  }

  get canLend(): boolean {
    return (this.s.card ?? 0) >= PURSE.price && this.s.lent === 0;
  }
  lend(): boolean {
    if (!this.canLend) return false;
    this.s.card! -= PURSE.price;
    this.s.due += PURSE.lend;
    this.s.lent = PURSE.lend;
    return true;
  }
  /** gives the card back; returns the yen on it */
  eject(): number | null {
    // not while it is still being paid from
    if (this.s.lent) return null;
    const { card } = this.s;
    this.s.card = null;
    return card;
  }

  owe(balls: number): void {
    this.s.due += balls;
  }
  /** a ball for the launcher, if one lies there; none is shot while the lower tray is full */
  take(): boolean {
    const { s } = this;
    if (s.full || s.upper <= s.rolling.length) return false;
    s.upper--;
    return true;
  }
  /** a shot that did not reach the field comes out in the lower tray */
  foul(): PurseEvent {
    this.s.lower++;
    return { t: 'drop', to: 'lower', way: 'foul' };
  }
  /** a handful from the lower tray into the upper; returns how many */
  scoop(): number {
    const { s } = this;
    const n = Math.min(PURSE.scoop, s.lower, PURSE.upper - s.upper);
    s.lower -= n;
    s.upper += n;
    for (let i = 0; i < n; i++) s.rolling.push(PURSE.roll);
    return n;
  }

  tick(): PurseEvent[] {
    const { s } = this;
    const out: PurseEvent[] = [];
    const { rolling, wait } = s;
    for (let i = 0; i < rolling.length; i++) rolling[i]--;
    while (rolling.length && rolling[0] <= 0) rolling.shift();
    if (wait.pay > 0) wait.pay--;
    else if (s.due > 0) {
      const to = s.upper < PURSE.upper ? 'upper' : s.lower < PURSE.lower ? 'lower' : null;
      if (to) {
        s.due--;
        if (s.lent > 0) s.lent--;
        s[to]++;
        if (to === 'upper') rolling.push(PURSE.roll);
        wait.pay = PURSE.pay - 1;
        out.push({ t: 'drop', to, way: 'pay' });
      }
    }
    if (wait.purge > 0) wait.purge--;
    else if (s.purge && s.upper > rolling.length && s.lower < PURSE.lower) {
      s.upper--;
      s.lower++;
      wait.purge = PURSE.purge - 1;
      out.push({ t: 'drop', to: 'lower', way: 'purge' });
    }
    if (wait.drain > 0) wait.drain--;
    else if (s.drain && s.lower > 0) {
      s.lower--;
      s.counted++;
      wait.drain = PURSE.drain - 1;
      out.push({ t: 'drained' });
    }
    // full until a good handful is out, so that it does not flicker
    const full = s.full ? s.lower > PURSE.lower - 20 : s.lower >= PURSE.lower;
    if (full !== s.full) {
      s.full = full;
      out.push({ t: 'full', on: full });
    }
    return out;
  }
}
