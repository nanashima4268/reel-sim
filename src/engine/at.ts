import { ORDERS } from './control.ts';
import { type CompiledMachine, type GameResult, Machine } from './machine.ts';
import { Rng } from './rng.ts';
import type { AtSpec } from './types.ts';

export type AtState = 'normal' | 'pre' | 'cz' | 'at';
export type PreTarget = 'cz' | 'direct' | 'ceiling';

export type AtEvent =
  | { type: 'zoneStart' }
  | { type: 'zoneEnd'; reason: 'atEnd' | 'limit' }
  /** `count` = won by 規定ゲーム数, not by the role of this game */
  | { type: 'preStart'; target: PreTarget; games: number; count?: true }
  | { type: 'czStart'; count?: true }
  | { type: 'czEnd'; success: boolean }
  | { type: 'atStart'; reason: 'cz' | 'direct' | 'ceiling' }
  | { type: 'add'; games: number }
  | { type: 'setStart'; set: number }
  | { type: 'atEnd'; sets: number; games: number };

/**
 * The AT state machine. Call `nav` after Machine.begin() (it needs the drawn entry) and `after`
 * with each finished game. It owns its own random stream so the lottery sequence is unaffected.
 */
export class AtController {
  state: AtState = 'normal';
  inZone = false;
  /** net medals in the zone (out - in) and the lowest value seen */
  zoneNet = 0;
  zoneLow = 0;
  /** normal games in the zone since the zone started or the last AT ended */
  ceilingCount = 0;
  /** the ceiling in force (shorter after an AT that ended in its first set) */
  ceiling: number;
  /** 規定ゲーム数: normal games since the last CZ or AT, and the count at which the next CZ is won */
  countGames = 0;
  countDue = 0;
  czLeft = 0;
  /** 前兆 games left and what starts after them */
  preLeft = 0;
  preTarget: PreTarget = 'cz';
  setLeft = 0;
  /** games left in the stretch without navigation before the next set */
  gapLeft = 0;
  set = 0;
  atGames = 0;
  added = 0;
  /** games left in 高確 (0 = 低確) */
  highLeft = 0;

  readonly spec: AtSpec;
  readonly cm: CompiledMachine;
  readonly setting: number;
  readonly rng: Rng;
  private readonly tagOf: (string | undefined)[];

  constructor(cm: CompiledMachine, setting: number, rng: Rng) {
    if (!cm.spec.at) throw new Error('machine has no AT spec');
    this.spec = cm.spec.at;
    this.ceiling = this.spec.ceiling;
    this.cm = cm;
    this.setting = setting;
    this.rng = rng;
    this.tagOf = cm.spec.lottery.map((e) => e.tag);
  }

  private hit(chance: number[] | undefined): boolean {
    return chance !== undefined && this.rng.u16() < chance[this.setting];
  }

  /** Correct stop orders to show for this game (indices into ORDERS), or null for no navigation. */
  nav(entry: number, mode: string): number[] | null {
    if (!this.inZone || mode !== 'normal' || this.gapLeft > 0) return null;
    if (this.state !== 'at' && !(this.state === 'cz' && this.spec.cz.nav)) return null;
    const orders = this.cm.correctOrders(this.cm.normal, entry);
    return orders && orders.length < ORDERS.length ? orders : null;
  }

  /**
   * What `after` will return for this game, decided from the lever-time facts only (the drawn
   * entry and the mode), without changing this controller or its random stream. Real machines
   * draw these at the lever; this engine draws them when the game ends, so the presentation
   * layer reads them here for lever-time notices. A zone end at the net limit depends on the
   * payout and is not predicted.
   */
  peek(entry: number, mode: GameResult['mode']): AtEvent[] {
    const copy: AtController = Object.assign(Object.create(AtController.prototype), this, { rng: this.rng.clone() });
    const bet = this.cm.spec.bet;
    return copy.after({ mode, bet, pay: 0, flag: 0, drawn: 0, completed: 0, entry, order: -1 });
  }

  /** Advance with a finished game. Returns what happened (for the cabinet and the logs). */
  after(r: GameResult): AtEvent[] {
    const ev: AtEvent[] = [];
    const spec = this.spec;
    if (!this.inZone) {
      // the zone starts on the game after it ended
      this.inZone = true;
      this.zoneNet = this.zoneLow = 0;
      this.ceilingCount = this.countGames = 0;
      if (spec.counts && this.countDue === 0) this.countDue = this.pick(spec.counts.table);
      ev.push({ type: 'zoneStart' });
      const h = spec.high;
      if (h) this.highLeft = this.hit(h.start) ? this.pick(h.games) : 0;
    }
    this.zoneNet += r.pay - r.bet;
    if (this.zoneNet < this.zoneLow) this.zoneLow = this.zoneNet;
    if (r.mode !== 'normal') return ev; // a lined-up bonus pauses the AT layer
    const tag = r.entry >= 0 ? this.tagOf[r.entry] : undefined;

    // leftFirst penalty (ORDERS 0 and 1 stop the left reel first): the game draws nothing and the ceiling
    // and 前兆 stand still, or stopping another reel first up to the ceiling would pay over 100%
    const off = spec.leftFirst === true && r.order >= 2 && this.state !== 'at';
    if (this.state === 'normal') {
      if (!off) {
        this.ceilingCount++;
        this.countGames++;
      }
      const t = tag && !off ? (this.highLeft > 0 ? spec.high!.normal : spec.normal)[tag] : undefined;
      this.tickHigh(off ? undefined : tag);
      if (this.hit(t?.at)) this.win(ev, 'direct');
      else if (this.hit(t?.cz)) this.win(ev, 'cz');
      else if (!off && this.ceilingCount >= this.ceiling) this.win(ev, 'ceiling');
      else if (!off && spec.counts && this.countGames >= this.countDue) this.win(ev, 'cz', true);
    } else if (this.state === 'pre') {
      if (!off) this.ceilingCount++;
      if (!off && --this.preLeft <= 0) this.launch(ev, this.preTarget);
    } else if (this.state === 'cz') {
      this.czLeft--;
      if (tag && !off && this.hit(spec.cz.success[tag])) {
        ev.push({ type: 'czEnd', success: true });
        this.startAt(ev, 'cz');
      } else if (this.czLeft <= 0) {
        ev.push({ type: 'czEnd', success: false });
        this.state = 'normal';
        this.countGames = 0;
        if (spec.counts) this.countDue = this.pick(spec.counts.table);
        if (this.ceilingCount >= this.ceiling) this.win(ev, 'ceiling');
      }
    } else {
      this.atGames++;
      const a = tag ? spec.at.add[tag] : undefined;
      if (a && this.hit(a.chance)) {
        const g = this.pick(a.table);
        this.setLeft += g;
        this.added += g;
        ev.push({ type: 'add', games: g });
      }
      if (this.gapLeft > 0) {
        if (--this.gapLeft === 0) ev.push({ type: 'setStart', set: this.set });
      } else if (--this.setLeft <= 0) {
        if (this.hit(spec.at.continue)) {
          this.set++;
          this.setLeft = spec.at.setGames;
          this.gapLeft = spec.at.gapGames ?? 0;
          if (this.gapLeft === 0) ev.push({ type: 'setStart', set: this.set });
        } else this.endZone(ev, 'atEnd');
      }
    }
    const net = spec.zone.measure === 'low' ? this.zoneNet - this.zoneLow : this.zoneNet;
    if (this.inZone && net >= spec.zone.netLimit) this.endZone(ev, 'limit');
    return ev;
  }

  /** 高確: one game passes; a role may start or renew it */
  private tickHigh(tag: string | undefined): void {
    const h = this.spec.high;
    if (!h) return;
    if (this.highLeft > 0) this.highLeft--;
    if (tag && this.hit(h.up[tag])) this.highLeft = Math.max(this.highLeft, this.pick(h.games));
  }

  /** A CZ/AT was won: start it now, or after its 前兆. */
  private win(ev: AtEvent[], target: PreTarget, count = false): void {
    const table = this.spec.pre?.[target];
    const games = table ? this.pick(table) : 0;
    const by = count ? { count: true as const } : {};
    if (games <= 0) return this.launch(ev, target, by);
    this.state = 'pre';
    this.preLeft = games;
    this.preTarget = target;
    ev.push({ type: 'preStart', target, games, ...by });
  }

  private launch(ev: AtEvent[], target: PreTarget, by: { count?: true } = {}): void {
    if (target !== 'cz') return this.startAt(ev, target);
    this.state = 'cz';
    this.czLeft = this.spec.cz.games;
    ev.push({ type: 'czStart', ...by });
  }

  private startAt(ev: AtEvent[], reason: 'cz' | 'direct' | 'ceiling'): void {
    this.state = 'at';
    this.set = 1;
    this.setLeft = this.spec.at.setGames;
    this.atGames = 0;
    this.added = 0;
    ev.push({ type: 'atStart', reason }, { type: 'setStart', set: 1 });
  }

  private endZone(ev: AtEvent[], reason: 'atEnd' | 'limit'): void {
    if (this.state === 'at') {
      const { ceiling, ceilingShort, counts } = this.spec;
      ev.push({ type: 'atEnd', sets: this.set, games: this.atGames });
      this.ceiling = ceilingShort !== undefined && this.set === 1 ? ceilingShort : ceiling;
      if (counts) this.countDue = this.pick(counts.pull && this.hit(counts.pull.chance) ? counts.pull.games : counts.table);
    }
    this.state = 'normal';
    this.inZone = false;
    this.czLeft = this.setLeft = this.gapLeft = this.preLeft = this.highLeft = 0;
    ev.push({ type: 'zoneEnd', reason });
  }

  private pick(table: [number, number][]): number {
    const total = table.reduce((a, [, w]) => a + w, 0);
    let v = this.rng.int(total);
    for (const [g, w] of table) {
      if (v < w) return g;
      v -= w;
    }
    return table[table.length - 1][0];
  }
}

/**
 * How a player plays an AT machine.
 * - max: the simulation test (every order correct, every flagged role lined up)
 * - nav: follows the navigation; without one stops left to right (順押し); random timing
 * - ignore: ignores the navigation; random order and timing (the random-press test)
 */
export type AtPlayer = 'max' | 'nav' | 'ignore';

export interface AtGame {
  result: GameResult;
  nav: number[] | null;
  events: AtEvent[];
}

export function playAt(m: Machine, at: AtController, player: AtPlayer, rng: Rng): AtGame {
  if (player === 'max') {
    const result = m.play('max');
    return { result, nav: null, events: at.after(result) };
  }
  if (player === 'ignore') {
    const result = m.play('random');
    return { result, nav: null, events: at.after(result) };
  }
  const b = m.begin();
  const nav = at.nav(b.entry, b.mode);
  const order = nav ? ORDERS[nav[rng.int(nav.length)]] : ORDERS[0];
  const n = m.m.reels.n;
  for (const r of order) m.stopReel(r, rng.int(n));
  const result = m.finish();
  return { result, nav, events: at.after(result) };
}

export interface AtStats {
  setting: number;
  player: AtPlayer;
  games: number;
  /** out / in over the whole run */
  rate: number;
  /** AT first hits (from normal), 1 in x normal games */
  firstHit: number;
  /** share of first hits by route */
  via: { cz: number; direct: number; ceiling: number };
  czProb: number;
  czSuccess: number;
  /** AT games per AT, net medals per AT game, net medals per AT */
  atGames: number;
  atNetPerGame: number;
  atNet: number;
  /** zone ends at the net limit, per AT */
  limitShare: number;
}

export function atStats(cm: CompiledMachine, setting: number, player: AtPlayer, games: number, seed: number): AtStats {
  const m = new Machine(cm, setting, new Rng(seed));
  const at = new AtController(cm, setting, new Rng(seed ^ 0x5a5a5a5a));
  const prng = new Rng(seed ^ 0x13579bdf);
  let inn = 0;
  let out = 0;
  let normalGames = 0;
  let firsts = 0;
  const via = { cz: 0, direct: 0, ceiling: 0 };
  let cz = 0;
  let czWin = 0;
  let atG = 0;
  let atNet = 0;
  let limits = 0;
  for (let g = 0; g < games; g++) {
    const inAt = at.state === 'at';
    if ((at.state === 'normal' || at.state === 'pre') && m.mode === 'normal') normalGames++;
    const { result, events } = playAt(m, at, player, prng);
    inn += result.bet;
    out += result.pay;
    if (inAt && result.mode === 'normal') {
      atG++;
      atNet += result.pay - result.bet;
    }
    for (const e of events) {
      if (e.type === 'atStart') {
        firsts++;
        via[e.reason]++;
      } else if (e.type === 'czStart') cz++;
      else if (e.type === 'czEnd' && e.success) czWin++;
      else if (e.type === 'zoneEnd' && e.reason === 'limit') limits++;
    }
  }
  return {
    setting: setting + 1,
    player,
    games,
    rate: out / inn,
    firstHit: normalGames / firsts,
    via: { cz: via.cz / firsts, direct: via.direct / firsts, ceiling: via.ceiling / firsts },
    czProb: normalGames / cz,
    czSuccess: czWin / cz,
    atGames: atG / firsts,
    atNetPerGame: atNet / atG,
    atNet: atNet / firsts,
    limitShare: limits / firsts,
  };
}
