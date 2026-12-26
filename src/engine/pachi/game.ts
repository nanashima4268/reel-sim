import { Rng } from '../rng.ts';

/**
 * The main board of a pachinko machine that joins picture wins (大当り) and small wins with a V mouth
 * (小当り): draws, held balls, doors, rounds and the time-saving state. It is told which mouths balls
 * enter and how much time passes, so the ball physics (table.ts) and the fast test (tools/pachi-test.ts)
 * run the same rules. Time is counted in whole ticks of half a millisecond, one physics step.
 */
export const TICKS = 2000;

/** a way to spend the time between start and stop of a draw */
export interface Pattern {
  id: string;
  seconds: number;
  /** out of the sum of the list */
  weight: number;
}
export interface PachiSpec {
  /** out of 65536 */
  jackpot: number;
  /** small wins on special draw 2 */
  small: number;
  /** out of 65536: a jackpot on special draw 1 is followed by the time-saving state */
  entry: number;
  rounds: { first: number; rush: number };
  /** draws with time saving */
  saving: number;
  prize: { heso: number; side: number; den: number; big: number; v: number };
  /** balls that close the big mouth, and its longest opening (s) */
  count: number;
  roundTime: number;
  /** seconds: before the first round, between rounds, after the last */
  opening: number;
  interval: number;
  ending: number;
  /** the small win: before the V mouth opens, open, and waiting for balls under way */
  small3: [number, number, number];
  /** the ordinary draw behind the gate, outside and inside the time-saving state */
  gate: { normal: Gate; saving: Gate };
  /** by the number of held balls when the draw starts (0-3 left), then for reach, by outcome */
  miss: Pattern[][];
  savingMiss: Pattern[];
  win: Pattern[];
  savingWin: Pattern[];
  /** rest between stop and next start (s) */
  rest: number;
  /** the machine shuts down at this gain over the day's lowest point */
  complete: number;
}
interface Gate {
  /** out of 65536 */
  p: number;
  /** length of the ordinary draw, one opening, and how many balls close it (s) */
  draw: number;
  open: number;
  count: number;
}

export type Mouthful = 'heso' | 'side' | 'den' | 'big' | 'v' | 'gate';
export type Outcome = 'miss' | 'small' | 'jackpot';
/** numbers taken when the ball goes in; they are judged when the draw starts */
export interface Held {
  win: number;
  kind: number;
  pattern: number;
}
/** what is settled about a held ball before its draw: its outcome, and whether a loss will reach however many balls are held then */
export interface Foresight {
  outcome: Outcome;
  sure: 'super' | 'reach' | 'none';
}
export interface Draw {
  special: 1 | 2;
  outcome: Outcome;
  /** this win leads into (or on with) the time-saving state */
  rush: boolean;
  pattern: string;
  ticks: number;
}
export type GameEvent =
  | { t: 'pay'; from: Mouthful; balls: number }
  | { t: 'hold'; special: 1 | 2; held: number }
  | { t: 'start'; draw: Draw }
  | { t: 'stop'; draw: Draw }
  | { t: 'open' | 'close'; door: Door }
  | { t: 'win'; rounds: number; rush: boolean }
  | { t: 'round'; round: number }
  | { t: 'end'; rush: boolean }
  | { t: 'savingEnd' }
  | { t: 'complete' };
export type Door = 'den' | 'big' | 'v';
export type Phase = 'idle' | 'draw' | 'rest' | 'small' | 'smallOpen' | 'smallWait' | 'opening' | 'round' | 'interval' | 'ending' | 'complete';

export interface GameState {
  phase: Phase;
  /** ticks left of the phase */
  left: number;
  draw: Draw | null;
  held: [Held[], Held[]];
  /** draws of the time-saving state that are left */
  saving: number;
  round: number;
  rounds: number;
  /** balls in the big mouth this round; a ball has gone through V */
  count: number;
  v: boolean;
  gate: { held: number[]; phase: 'idle' | 'draw' | 'open'; left: number; hit: boolean; count: number };
  open: Door[];
  /** balls shot and paid, and the lowest and present difference */
  shot: number;
  paid: number;
  low: number;
  rng: number[];
}

const pick = (list: Pattern[], u16: number): Pattern => {
  let r = (u16 / 65536) * list.reduce((a, p) => a + p.weight, 0);
  for (const p of list) if ((r -= p.weight) < 0) return p;
  return list[list.length - 1];
};
const ticks = (s: number) => Math.round(s * TICKS);

export class PachiGame {
  readonly spec: PachiSpec;
  s: GameState;
  private rng: Rng;
  private out: GameEvent[] = [];
  /** Told what each ball held on special draw 1 is worth: for the look-ahead alone (omen.ts), so it is no event that others hear */
  foretell: ((f: Foresight | null) => void) | null = null;

  constructor(spec: PachiSpec, seed: number, state?: GameState) {
    this.spec = spec;
    this.rng = state ? Rng.from(state.rng) : new Rng(seed);
    this.s = state
      ? structuredClone(state)
      : {
          phase: 'idle', left: 0, draw: null, held: [[], []], saving: 0, round: 0, rounds: 0, count: 0, v: false,
          gate: { held: [], phase: 'idle', left: 0, hit: false, count: 0 }, open: [], shot: 0, paid: 0, low: 0, rng: [],
        };
  }

  save(): GameState {
    return structuredClone({ ...this.s, rng: this.rng.words() });
  }

  isOpen(d: Door): boolean {
    return this.s.open.includes(d);
  }
  /** the player should shoot to the right */
  get right(): boolean {
    const { s } = this;
    return s.saving > 0 || s.held[1].length > 0 || (s.phase !== 'idle' && s.phase !== 'draw' && s.phase !== 'rest') || s.draw?.special === 2;
  }

  shoot(): void {
    this.s.shot++;
    this.s.low = Math.min(this.s.low, this.s.paid - this.s.shot);
  }
  /** a shot that rolled back into the tray */
  foul(): void {
    this.s.shot--;
  }

  /** a ball has gone into a mouth */
  enter(at: Mouthful): GameEvent[] {
    const { s, spec } = this;
    this.out = [];
    if (at !== 'gate') {
      s.paid += spec.prize[at];
      this.out.push({ t: 'pay', from: at, balls: spec.prize[at] });
    }
    if (at === 'heso' || at === 'den') {
      const i = at === 'heso' ? 0 : 1;
      // the numbers are taken even when the ball cannot be held, so that the stream does not depend on it
      const held: Held = { win: this.rng.u16(), kind: this.rng.u16(), pattern: this.rng.u16() };
      if (s.held[i].length < 4) {
        s.held[i].push(held);
        this.out.push({ t: 'hold', special: i ? 2 : 1, held: s.held[i].length });
        if (i === 0) this.foretell?.(this.foresee(held));
      }
    }
    if (at === 'gate') {
      const r = this.rng.u16();
      if (s.gate.held.length < 4) s.gate.held.push(r);
    }
    if (at === 'den' && this.isOpen('den') && ++s.gate.count >= this.gate.count) s.gate.left = 0;
    if (at === 'big' && s.phase === 'round' && ++s.count >= spec.count) s.left = 0;
    if (at === 'v' && (s.phase === 'smallOpen' || s.phase === 'smallWait')) s.v = true;
    this.settle();
    return this.out;
  }

  /** time goes on by `n` ticks, never past more than one change of phase at a time */
  tick(n = 1): GameEvent[] {
    this.out = [];
    this.s.left -= n;
    this.s.gate.left -= n;
    this.settle();
    return this.out;
  }

  private get gate(): Gate {
    return this.s.saving > 0 ? this.spec.gate.saving : this.spec.gate.normal;
  }
  private door(d: Door, open: boolean): void {
    if (this.isOpen(d) === open) return;
    this.s.open = open ? [...this.s.open, d] : this.s.open.filter((o) => o !== d);
    this.out.push({ t: open ? 'open' : 'close', door: d });
  }
  private to(phase: Phase, seconds: number): void {
    this.s.phase = phase;
    this.s.left = ticks(seconds);
  }

  private settle(): void {
    this.settleGate();
    const { s, spec } = this;
    if (s.phase === 'complete' || (s.phase !== 'idle' && s.left > 0)) return;
    switch (s.phase) {
      case 'idle':
        return this.start();
      case 'rest':
        s.phase = 'idle';
        return this.start();
      case 'draw': {
        const draw = s.draw!;
        this.out.push({ t: 'stop', draw });
        if (draw.outcome === 'jackpot') return this.win(draw.special === 1 ? spec.rounds.first : spec.rounds.rush);
        if (draw.outcome === 'small') return this.to('small', spec.small3[0]);
        this.saved();
        return this.to('rest', spec.rest);
      }
      case 'small':
        s.v = false;
        this.door('v', true);
        return this.to('smallOpen', spec.small3[1]);
      case 'smallOpen':
        this.door('v', false);
        return this.to('smallWait', spec.small3[2]);
      case 'smallWait':
        if (s.v) return this.win(spec.rounds.rush);
        this.saved();
        return this.to('rest', spec.rest);
      case 'opening':
      case 'interval':
        s.count = 0;
        s.round++;
        this.out.push({ t: 'round', round: s.round });
        this.door('big', true);
        return this.to('round', spec.roundTime);
      case 'round':
        this.door('big', false);
        return s.round < s.rounds ? this.to('interval', spec.interval) : this.to('ending', spec.ending);
      case 'ending': {
        const rush = s.draw!.rush;
        s.saving = rush ? spec.saving : 0;
        this.out.push({ t: 'end', rush });
        if (s.paid - s.shot - s.low >= spec.complete) {
          this.out.push({ t: 'complete' });
          return this.to('complete', 0);
        }
        return this.to('rest', spec.rest);
      }
    }
  }

  /** one draw of the time-saving state is used up when it ends without a win */
  private saved(): void {
    if (this.s.saving > 0 && --this.s.saving === 0) this.out.push({ t: 'savingEnd' });
  }

  private win(rounds: number): void {
    const { s } = this;
    s.rounds = rounds;
    s.round = 0;
    // the state in which it was won ends here (rule: it changes only with a jackpot or by its count)
    s.saving = 0;
    this.out.push({ t: 'win', rounds, rush: s.draw!.rush });
    this.to('opening', this.spec.opening);
  }

  /** the outcome of a held ball; the order of the ranges never leaves the machine */
  judge(special: 1 | 2, h: Held): Outcome {
    if (h.win < this.spec.jackpot) return 'jackpot';
    return special === 2 && h.win < this.spec.jackpot + this.spec.small ? 'small' : 'miss';
  }

  /** what a ball held on special draw 1 is worth; null while nothing may be foretold */
  private foresee(h: Held): Foresight | null {
    const { spec } = this;
    if (this.right) return null;
    const outcome = this.judge(1, h);
    // how a loss is drawn hangs on the balls held when it starts, so only what comes in every case is known
    const all = spec.miss.map((list) => pick(list, h.pattern).id);
    return { outcome, sure: all.every((id) => id === 'super') ? 'super' : all.every((id) => id === 'super' || id === 'reach') ? 'reach' : 'none' };
  }

  private start(): void {
    const { s, spec } = this;
    const special = s.held[1].length ? 2 : s.held[0].length ? 1 : 0;
    if (!special) {
      s.left = 0;
      s.draw = null;
      return;
    }
    const h = s.held[special - 1].shift()!;
    const outcome = this.judge(special, h);
    const quick = special === 2;
    const list = outcome === 'miss' ? (quick ? spec.savingMiss : spec.miss[s.held[0].length]) : quick ? spec.savingWin : spec.win;
    const p = pick(list, h.pattern);
    s.draw = { special, outcome, rush: outcome !== 'miss' && (special === 2 || h.kind < spec.entry), pattern: p.id, ticks: ticks(p.seconds) };
    s.phase = 'draw';
    s.left = s.draw.ticks;
    this.out.push({ t: 'start', draw: s.draw });
  }

  private settleGate(): void {
    const { s } = this;
    const g = s.gate;
    if (g.phase !== 'idle' && g.left > 0) return;
    if (g.phase === 'draw' && g.hit) {
      g.phase = 'open';
      g.count = 0;
      g.left = ticks(this.gate.open);
      this.door('den', true);
      return;
    }
    if (g.phase === 'open') this.door('den', false);
    g.phase = 'idle';
    g.left = 0;
    // no ordinary draw starts during a jackpot, so that the flap mouth does not take its balls
    if (!g.held.length || s.phase === 'opening' || s.phase === 'round' || s.phase === 'interval' || s.phase === 'ending' || s.phase === 'complete') return;
    g.hit = g.held.shift()! < this.gate.p;
    g.phase = 'draw';
    g.left = ticks(this.gate.draw);
  }
}
