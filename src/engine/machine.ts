import { type ControlCase, newStopState, ORDERS, orderIndex, plainCase, pushStop, ReelControl, type StopState } from './control.ts';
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
  /** index of the drawn lottery entry (-1 = nothing drawn) */
  entry: number;
  /** stop order used (index into ORDERS); -1 for the max player */
  order: number;
  /** final center positions (random player only) */
  stops?: number[];
}

export interface CompiledLottery {
  cumulative: Uint32Array[]; // per setting
  masks: number[];
  /** per entry: allowed/target masks per stop order (null = order independent) */
  orderMasks: ({ allowed: number[]; target: number[]; correct: boolean[] } | null)[];
  /** control cases asked for so far, per entry + 1 (see CompiledMachine.caseFor) */
  cases: { extra: number; drop: number; c: ControlCase }[][];
}

const REEL_LETTERS = 'LCR';

/** Stop-order indices (into ORDERS) matching a pattern like "LCR" or "C**". */
export function ordersMatching(pattern: string): number[] {
  if (!/^[LCR*]{3}$/.test(pattern)) throw new Error(`bad stop order pattern ${pattern}`);
  return ORDERS.flatMap((o, i) => (o.every((r, k) => pattern[k] === '*' || pattern[k] === REEL_LETTERS[r]) ? [i] : []));
}

function compileLottery(reels: CompiledReels, entries: LotteryEntry[], settings: number, rt?: string): CompiledLottery {
  const masks = entries.map((e) => reels.mask(e.roles));
  const orderMasks = entries.map((e, i) => {
    const o = e.order;
    if (!o) return null;
    const hit = reels.mask(o.hit);
    const miss = reels.mask(o.miss);
    if ((hit | miss) & ~masks[i]) throw new Error(`order roles must be part of the flag (${e.roles.join('+')})`);
    const base = masks[i] & ~(hit | miss);
    const correct = ORDERS.map(() => false);
    for (const pat of o.correct) for (const k of ordersMatching(pat)) correct[k] = true;
    const allowed = correct.map((c) => base | (c ? hit : miss));
    return { allowed, target: allowed, correct };
  });
  const cumulative: Uint32Array[] = [];
  for (let s = 0; s < settings; s++) {
    const c = new Uint32Array(entries.length);
    let acc = 0;
    entries.forEach((e, i) => {
      acc += (rt !== undefined && e.rtWeights?.[rt]) ? e.rtWeights[rt][s] : e.weights[s];
      c[i] = acc;
    });
    if (acc > 65536) throw new Error(`lottery weights exceed 65536 for setting ${s + 1}`);
    cumulative.push(c);
  }
  return { cumulative, masks, orderMasks, cases: [-1, ...entries.keys()].map(() => []) };
}

/** index of the drawn entry, or -1 */
function draw(lot: CompiledLottery, setting: number, v: number): number {
  const c = lot.cumulative[setting];
  for (let i = 0; i < c.length; i++) if (v < c[i]) return i;
  return -1;
}

/** Shared, reusable compiled machine (control memo is shared across instances for speed). */
export class CompiledMachine {
  readonly reels: CompiledReels;
  readonly control: ReelControl;
  /** normal-state lottery of the initial RT state (or the only one) */
  readonly normal: CompiledLottery;
  /** normal-state lottery per RT state */
  readonly normalByRt = new Map<string, CompiledLottery>();
  readonly bbLot: CompiledLottery;
  readonly rbLot: CompiledLottery;
  readonly bbMask: number;
  readonly rbMask: number;
  readonly bonusMask: number;
  readonly replayMask: number;
  readonly pay: number[];
  /** role mask of each RT move (0 = not moved by a role) */
  readonly rtRoles: number[];
  readonly spec: MachineSpec;

  constructor(spec: MachineSpec) {
    this.spec = spec;
    this.reels = new CompiledReels(spec);
    const symbol = (id: string) => spec.symbols.findIndex((y) => y.id === id);
    for (const [tag, list] of Object.entries(spec.shapes ?? {}))
      this.shapes.set(tag, list.map((s) => ({ score: s.score, cells: s.cells.map(([r, row, ids]) => [r, row, ids.map(symbol)]) })));
    const scores = spec.roles.map((r) => {
      if (r.avoid) return -5000;
      const bonus = r.kind === 'BB' || r.kind === 'RB';
      // a replay may never be missed, so it comes before the bonus too
      if (spec.priority === 'bonus-first') return bonus ? 10000 : r.kind === 'replay' ? 20000 : 100 + r.pay;
      return bonus ? 100 : 10000 + r.pay;
    });
    const bonusIds = spec.roles.filter((r) => r.kind === 'BB' || r.kind === 'RB').map((r) => r.id);
    this.control = new ReelControl(this.reels, scores, this.reels.mask(bonusIds), (spec.reach ?? []).map((f) => f.map((id) => (id === null ? -1 : spec.symbols.findIndex((y) => y.id === id)))), spec.avoidFakeLines);
    this.normal = compileLottery(this.reels, spec.lottery, spec.settings, spec.rt?.initial);
    if (spec.rt) {
      const replayIds = new Set(spec.roles.filter((r) => r.kind === 'replay').map((r) => r.id));
      for (const e of spec.lottery)
        if (e.rtWeights && !e.roles.every((id) => replayIds.has(id))) throw new Error('rtWeights only on replay-only entries');
      for (const st of spec.rt.states)
        this.normalByRt.set(st.id, st.id === spec.rt.initial ? this.normal : compileLottery(this.reels, spec.lottery, spec.settings, st.id));
    }
    this.bbLot = compileLottery(this.reels, spec.bb.lottery, spec.settings);
    this.rbLot = compileLottery(this.reels, spec.rb?.lottery ?? [], spec.settings);
    this.bbMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'BB').map((r) => r.id));
    this.rbMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'RB').map((r) => r.id));
    this.bonusMask = this.bbMask | this.rbMask;
    this.replayMask = this.reels.mask(spec.roles.filter((r) => r.kind === 'replay').map((r) => r.id));
    this.pay = spec.roles.map((r) => r.pay);
    this.rtRoles = (spec.rt?.on ?? []).map((t) => (t.event === 'role' ? this.reels.mask([t.role!]) : 0));
  }

  private readonly cases = new Map<string, ControlCase>();
  /** MachineSpec.shapes with symbol indices, by lottery tag */
  private readonly shapes = new Map<string, NonNullable<ControlCase['shapes']>>();

  /**
   * Control case for an entry of `lot` (-1 = nothing drawn) with `extra` roles (a held bonus) added
   * to every stop order. `drop` roles are removed from the entry first (a bonus that cannot be drawn
   * while another is held).
   */
  caseFor(lot: CompiledLottery, entry: number, extra = 0, drop = 0): ControlCase {
    const known = lot.cases[entry + 1];
    for (const k of known) if (k.extra === extra && k.drop === drop) return k.c;
    const c = this.makeCase(lot, entry, extra, drop);
    known.push({ extra, drop, c });
    return c;
  }

  private makeCase(lot: CompiledLottery, entry: number, extra: number, drop: number): ControlCase {
    const om = entry >= 0 ? lot.orderMasks[entry] : null;
    const tag = lot === this.normal && entry >= 0 ? this.spec.lottery[entry].tag : undefined;
    const shapes = tag ? this.shapes.get(tag) : undefined;
    if (!om) {
      const mask = ((entry >= 0 ? lot.masks[entry] : 0) & ~drop) | extra;
      return shapes ? { ...plainCase(mask), key: `s${tag}:${mask}`, shapes } : this.plain(mask);
    }
    const key = `o${this.lotteryId(lot)}:${entry}:${extra}:${drop}`;
    let c = this.cases.get(key);
    if (!c) {
      const allowed = om.allowed.map((a) => (a & ~drop) | extra);
      c = { key, ordered: true, allowed, target: allowed, correct: om.correct, ...(shapes && { shapes }) };
      this.cases.set(key, c);
    }
    return c;
  }

  plain(mask: number): ControlCase {
    const key = `m${mask}`;
    let c = this.cases.get(key);
    if (!c) {
      c = plainCase(mask);
      this.cases.set(key, c);
    }
    return c;
  }

  private readonly shown = new Map<ControlCase, number>();

  /** roles displayed in the simulation test: best stop order, every role allowed in that order */
  bestShown(c: ControlCase): number {
    let best = this.shown.get(c);
    if (best === undefined) {
      best = c.allowed[0];
      for (const t of c.allowed) if (this.payOf(t & ~this.bonusMask) > this.payOf(best & ~this.bonusMask)) best = t;
      // order-dependent replays pay the same in every order: all of them count as displayed (docs/specs/machines.md)
      if (best & this.replayMask) for (const t of c.allowed) best |= t & this.replayMask;
      this.shown.set(c, best);
    }
    return best;
  }

  private lotteryId(lot: CompiledLottery): number {
    // RT variants of the normal lottery share entries (and so control cases) with it
    return lot === this.bbLot ? 1 : lot === this.rbLot ? 2 : 0;
  }

  /** stop orders (indices into ORDERS) that are correct for an entry; null if order does not matter */
  correctOrders(lot: CompiledLottery, entry: number): number[] | null {
    const om = entry >= 0 ? lot.orderMasks[entry] : null;
    return om ? om.correct.flatMap((c, i) => (c ? [i] : [])) : null;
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
  /** RT state id ('' when the machine has no RT) */
  rt: string;
  rtGames = 0;

  readonly m: CompiledMachine;
  /** 0-based setting */
  readonly setting: number;
  readonly rng: Rng;

  constructor(m: CompiledMachine, setting: number, rng: Rng) {
    this.m = m;
    this.setting = setting;
    this.rng = rng;
    this.rt = m.spec.rt?.initial ?? '';
  }

  private rtMove(event: 'flag' | 'display' | 'end' | 'role', completed = 0): void {
    const rt = this.m.spec.rt;
    if (!rt) return;
    for (let i = 0; i < rt.on.length; i++) {
      const t = rt.on[i];
      if (t.event !== event || (t.from && !t.from.includes(this.rt))) continue;
      if (event === 'role' && !(completed & this.m.rtRoles[i])) continue;
      this.rt = t.to;
      this.rtGames = 0;
      return;
    }
  }

  /** (e): count a finished game in the current RT state */
  private rtTick(): void {
    const rt = this.m.spec.rt;
    if (!rt) return;
    const st = rt.states.find((x) => x.id === this.rt);
    if (st?.games === undefined) return;
    if (++this.rtGames >= st.games) {
      this.rt = st.next!;
      this.rtGames = 0;
    }
  }

  private cur: { mode: Mode; bet: number; flag: number; entry: number; ctl: ControlCase; bonusFlag: number; newBonus: number } | null = null;
  private stop: StopState = newStopState();

  /** Lever on: bet, draw the lottery. Returns what the cabinet may show (e.g. a lamp at lever time). */
  begin(): { mode: Mode; bet: number; newBonus: number; held: number; entry: number } {
    const m = this.m;
    const spec = m.spec;
    this.stop = newStopState();
    if (this.mode === 'normal') {
      const bet = this.replayNext ? 0 : spec.bet;
      this.replayNext = false;
      const lot = this.rt ? m.normalByRt.get(this.rt)! : m.normal;
      const entry = draw(lot, this.setting, this.rng.u16());
      const drop = this.held ? m.bonusMask : 0; // a new bonus cannot be drawn while one is held
      const flag = (entry >= 0 ? m.normal.masks[entry] : 0) & ~drop;
      const newBonus = flag & m.bonusMask;
      const bonusFlag = newBonus | this.held;
      const ctl = m.caseFor(m.normal, entry, this.held, drop);
      this.cur = { mode: 'normal', bet, flag, entry, ctl, bonusFlag, newBonus };
      return { mode: 'normal', bet, newBonus, held: this.held, entry };
    }
    const lot = this.mode === 'BB' ? m.bbLot : m.rbLot;
    const entry = draw(lot, this.setting, this.rng.u16());
    const flag = entry >= 0 ? lot.masks[entry] : 0;
    const bet = (this.mode === 'BB' ? spec.bb : spec.rb!).bet;
    this.cur = { mode: this.mode, bet, flag, entry, ctl: m.caseFor(lot, entry), bonusFlag: 0, newBonus: 0 };
    return { mode: this.mode, bet, newBonus: 0, held: 0, entry };
  }

  /** A stop button: `press` is the symbol index that would be centered next when the button was pressed. */
  stopReel(reel: number, press: number): number {
    const c = this.cur;
    if (!c) throw new Error('stopReel before begin');
    if (this.stop.pos[reel] >= 0) throw new Error(`reel ${reel} already stopped`);
    const p = this.m.control.decide(c.ctl, this.stop, reel, press);
    pushStop(this.stop, reel, p);
    return p;
  }

  /** All reels stopped (or `max` = every flagged role displayed). Pays and advances the state. */
  finish(max = false): GameResult {
    const m = this.m;
    const spec = m.spec;
    const c = this.cur;
    if (!c) throw new Error('finish before begin');
    this.cur = null;
    let order = -1;
    let completed: number;
    let stops: number[] | undefined;
    if (max) {
      completed = m.bestShown(c.ctl);
    } else {
      const st = this.stop;
      if (st.pos[0] < 0 || st.pos[1] < 0 || st.pos[2] < 0) throw new Error('finish before every reel stopped');
      stops = [st.pos[0], st.pos[1], st.pos[2]];
      order = orderIndex(st.first, st.second);
      completed = m.reels.completed(stops);
    }
    if (c.mode === 'normal') {
      const pay = m.payOf(completed & ~m.bonusMask);
      if (completed & m.replayMask) this.replayNext = true;
      this.rtTick();
      if (completed & m.bonusMask) {
        this.mode = completed & m.bbMask ? 'BB' : 'RB';
        this.held = 0;
        this.bonusPaid = this.bonusGames = this.bonusWins = 0;
        this.rtMove('display');
      } else {
        this.held = c.bonusFlag;
        if (c.newBonus) this.rtMove('flag');
        else if (!this.held) this.rtMove('role', completed);
      }
      return { mode: 'normal', bet: c.bet, pay, flag: c.flag | c.bonusFlag, drawn: c.flag, entry: c.entry, order, completed, stops };
    }
    const bonus = c.mode === 'BB' ? spec.bb : spec.rb!;
    const pay = m.payOf(completed);
    this.bonusGames++;
    this.bonusPaid += pay;
    if (pay > 0) this.bonusWins++;
    const over =
      (bonus.endWhenPaidOver !== undefined && this.bonusPaid > bonus.endWhenPaidOver) ||
      (bonus.maxWins !== undefined && this.bonusWins >= bonus.maxWins) ||
      (bonus.maxGames !== undefined && this.bonusGames >= bonus.maxGames);
    this.rtTick();
    if (over) {
      this.mode = 'normal';
      this.rtMove('end');
    }
    return { mode: c.mode, bet: c.bet, pay, flag: c.flag, drawn: c.flag, entry: c.entry, order, completed, stops };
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
