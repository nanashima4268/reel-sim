import { ReelControl } from './control.ts';
import { CompiledReels } from './reels.ts';
import { Rng } from './rng.ts';
import type { LotteryEntry, MachineSpec } from './types.ts';

export type Mode = 'normal' | 'BB' | 'RB';

/** How the player stops the reels. */
export type Player =
  /** random order, random timing (the regulation's 実射試験) */
  | 'random'
  /** every flagged role is displayed with maximum payout (the regulation's シミュレーション試験) */
  | 'max';

export interface GameResult {
  mode: Mode;
  /** medals bet this game (0 on a replay game) */
  bet: number;
  /** medals paid this game */
  pay: number;
  /** flagged role mask (after carry-over adjustments, includes a held bonus) */
  flag: number;
  /** roles drawn by this game's lottery (a held bonus is not included) */
  drawn: number;
  /** completed role mask */
  completed: number;
  /** final center positions (random player only) */
  stops?: number[];
}

interface CompiledLottery {
  cumulative: Uint32Array[]; // per setting
  masks: number[];
}

function compileLottery(reels: CompiledReels, entries: LotteryEntry[], settings: number): CompiledLottery {
  const masks = entries.map((e) => reels.mask(e.roles));
  const cumulative: Uint32Array[] = [];
  for (let s = 0; s < settings; s++) {
    const c = new Uint32Array(entries.length);
    let acc = 0;
    entries.forEach((e, i) => {
      acc += e.weights[s];
      c[i] = acc;
    });
    if (acc > 65536) throw new Error(`lottery weights exceed 65536 for setting ${s + 1}`);
    cumulative.push(c);
  }
  return { cumulative, masks };
}

function draw(lot: CompiledLottery, setting: number, v: number): number {
  const c = lot.cumulative[setting];
  for (let i = 0; i < c.length; i++) if (v < c[i]) return lot.masks[i];
  return 0;
}

/** Shared, reusable compiled machine (control memo is shared across instances for speed). */
export class CompiledMachine {
  readonly reels: CompiledReels;
  readonly control: ReelControl;
  readonly normal: CompiledLottery;
  readonly bbLot: CompiledLottery;
  readonly rbLot: CompiledLottery;
  readonly bbMask: number;
  readonly rbMask: number;
  readonly bonusMask: number;
  readonly replayMask: number;
  readonly pay: number[];
  readonly spec: MachineSpec;

  constructor(spec: MachineSpec) {
    this.spec = spec;
    this.reels = new CompiledReels(spec);
    const scores = spec.roles.map((r) => {
      const bonus = r.kind === 'BB' || r.kind === 'RB';
      if (spec.priority === 'bonus-first') return bonus ? 10000 : 100 + r.pay;
      return bonus ? 100 : 10000 + r.pay;
    });
    this.control = new ReelControl(this.reels, scores);
    this.normal = compileLottery(this.reels, spec.lottery, spec.settings);
    this.bbLot = compileLottery(this.reels, spec.bb.lottery, spec.settings);
    this.rbLot = compileLottery(this.reels, spec.rb.lottery, spec.settings);
    this.bbMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'BB').map((r) => r.id));
    this.rbMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'RB').map((r) => r.id));
    this.bonusMask = this.bbMask | this.rbMask;
    this.replayMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'replay').map((r) => r.id));
    this.pay = spec.roles.map((r) => r.pay);
  }

  payOf(mask: number): number {
    let p = 0;
    for (let i = 0; i < this.pay.length; i++) if (mask & (1 << i)) p += this.pay[i];
    return p;
  }
}

/** One machine on the floor: holds the game state. */
export class Machine {
  mode: Mode = 'normal';
  /** bonus flag carried over (0 if none) */
  held = 0;
  replayNext = false;
  bonusPaid = 0;
  bonusGames = 0;
  bonusWins = 0;

  readonly m: CompiledMachine;
  /** 0-based setting */
  readonly setting: number;
  readonly rng: Rng;

  constructor(m: CompiledMachine, setting: number, rng: Rng) {
    this.m = m;
    this.setting = setting;
    this.rng = rng;
  }

  private cur: { mode: Mode; bet: number; flag: number; allowed: number; bonusFlag: number; newBonus: number } | null = null;
  private readonly pos = new Int8Array(3);

  /** Lever on: bet, draw the lottery. Returns what the cabinet may show (e.g. a lamp at lever time). */
  begin(): { mode: Mode; bet: number; newBonus: number; held: number } {
    const m = this.m;
    const spec = m.spec;
    this.pos.fill(-1);
    if (this.mode === 'normal') {
      const bet = this.replayNext ? 0 : spec.bet;
      this.replayNext = false;
      let flag = draw(m.normal, this.setting, this.rng.u16());
      if (this.held) flag &= ~m.bonusMask; // a new bonus cannot be drawn while one is held
      const newBonus = flag & m.bonusMask;
      const bonusFlag = newBonus | this.held;
      this.cur = { mode: 'normal', bet, flag, allowed: flag | bonusFlag, bonusFlag, newBonus };
      return { mode: 'normal', bet, newBonus, held: this.held };
    }
    const lot = this.mode === 'BB' ? m.bbLot : m.rbLot;
    const flag = draw(lot, this.setting, this.rng.u16());
    const bet = (this.mode === 'BB' ? spec.bb : spec.rb).bet;
    this.cur = { mode: this.mode, bet, flag, allowed: flag, bonusFlag: 0, newBonus: 0 };
    return { mode: this.mode, bet, newBonus: 0, held: 0 };
  }

  /** A stop button: `press` is the symbol index that would be centered next when the button was pressed. */
  stopReel(reel: number, press: number): number {
    const c = this.cur;
    if (!c) throw new Error('stopReel before begin');
    const p = this.m.control.decide(c.allowed, c.allowed, this.pos, reel, press);
    this.pos[reel] = p;
    return p;
  }

  /** All reels stopped (or `max` = every flagged role displayed). Pays and advances the state. */
  finish(max = false): GameResult {
    const m = this.m;
    const spec = m.spec;
    const c = this.cur;
    if (!c) throw new Error('finish before begin');
    this.cur = null;
    const stops = max ? undefined : [this.pos[0], this.pos[1], this.pos[2]];
    const completed = max ? c.allowed : m.reels.completed(stops!);
    if (c.mode === 'normal') {
      const pay = m.payOf(completed & ~m.bonusMask);
      if (completed & m.replayMask) this.replayNext = true;
      if (completed & m.bonusMask) {
        this.mode = completed & m.bbMask ? 'BB' : 'RB';
        this.held = 0;
        this.bonusPaid = this.bonusGames = this.bonusWins = 0;
      } else {
        this.held = c.bonusFlag;
      }
      return { mode: 'normal', bet: c.bet, pay, flag: c.flag | c.bonusFlag, drawn: c.flag, completed, stops };
    }
    const bonus = c.mode === 'BB' ? spec.bb : spec.rb;
    const pay = m.payOf(completed);
    this.bonusGames++;
    this.bonusPaid += pay;
    if (pay > 0) this.bonusWins++;
    const over =
      (bonus.endWhenPaidOver !== undefined && this.bonusPaid > bonus.endWhenPaidOver) ||
      (bonus.maxWins !== undefined && this.bonusWins >= bonus.maxWins) ||
      (bonus.maxGames !== undefined && this.bonusGames >= bonus.maxGames);
    if (over) this.mode = 'normal';
    return { mode: c.mode, bet: c.bet, pay, flag: c.flag, drawn: c.flag, completed, stops };
  }

  /** Play one whole game automatically. */
  play(player: Player): GameResult {
    this.begin();
    if (player === 'max') return this.finish(true);
    const order = [0, 1, 2];
    for (let i = 2; i > 0; i--) {
      const j = this.rng.int(i + 1);
      [order[i], order[j]] = [order[j], order[i]];
    }
    const n = this.m.reels.n;
    for (const r of order) this.stopReel(r, this.rng.int(n));
    return this.finish();
  }
}
