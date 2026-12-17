import { ORDERS } from './control.ts';
import { type CompiledMachine, type GameResult, Machine } from './machine.ts';
import { Rng } from './rng.ts';
import type { ArtSpec } from './types.ts';

/** pre: ART is won and its 前兆 runs. prep: announced, but the RT is not up yet (navigated, games not counted). */
export type ArtState = 'normal' | 'pre' | 'prep' | 'art';

export type ArtEvent =
  /** `pre` = 前兆 games before it is announced */
  | { type: 'artWin'; reason: 'role' | 'BB' | 'RB' | 'ceiling'; pre: number }
  /** the win is announced: navigation starts with the next game */
  | { type: 'artReveal' }
  /** the high RT was reached: games count from the next game */
  | { type: 'artStart'; resumed: boolean }
  | { type: 'add'; games: number }
  | { type: 'setStart'; set: number }
  | { type: 'artEnd'; sets: number; games: number };

/**
 * The ART state machine. Call `nav` after Machine.begin() and `after` with each finished game (after
 * Machine.finish(), so `m.rt` is the state for the next game). It owns its own random stream.
 */
export class ArtController {
  state: ArtState = 'normal';
  /** normal games since the last bonus or ART */
  sinceHit = 0;
  set = 0;
  left = 0;
  games = 0;
  /** 高確 games left (0 = 低確) */
  highLeft = 0;
  preLeft = 0;
  private started = false;
  /** RT state for the next game */
  private rt: string;
  readonly spec: ArtSpec;
  readonly cm: CompiledMachine;
  readonly setting: number;
  readonly rng: Rng;
  private readonly tagOf: (string | undefined)[];

  constructor(cm: CompiledMachine, setting: number, rng: Rng) {
    if (!cm.spec.art) throw new Error('machine has no ART spec');
    this.spec = cm.spec.art;
    this.cm = cm;
    this.setting = setting;
    this.rng = rng;
    this.rt = cm.spec.rt?.initial ?? '';
    this.tagOf = cm.spec.lottery.map((e) => e.tag);
  }

  private hit(chance: number[] | undefined): boolean {
    return chance !== undefined && this.rng.u16() < chance[this.setting];
  }

  /** Correct stop orders to show for this game (indices into ORDERS), or null for no navigation. */
  nav(entry: number, mode: string): number[] | null {
    if (this.state === 'normal' || this.state === 'pre' || mode !== 'normal') return null;
    if (this.spec.waitRt !== undefined && this.rt === this.spec.waitRt) return null;
    const orders = this.cm.correctOrders(this.cm.normal, entry);
    return orders && orders.length < ORDERS.length ? orders : null;
  }

  /**
   * What `after` will draw for this normal-mode game (ART win, add, the set's end), from the lever-time facts
   * only, without changing this controller or its random stream. Events that depend on the stops (the RT
   * moving: artStart, a drop to prep) are not predicted. Bonus games return nothing.
   */
  peek(entry: number, mode: GameResult['mode']): ArtEvent[] {
    if (mode !== 'normal') return [];
    const copy: ArtController = Object.assign(Object.create(ArtController.prototype), this, { rng: this.rng.clone() });
    const bet = this.cm.spec.bet;
    const r: GameResult = { mode, bet, pay: 0, flag: 0, drawn: 0, completed: 0, entry, order: -1 } as GameResult;
    return copy.after(r, { rt: this.rt, mode: 'normal' } as Machine).filter((e) => e.type !== 'artStart');
  }

  after(r: GameResult, m: Machine): ArtEvent[] {
    const ev: ArtEvent[] = [];
    this.rt = m.rt;
    const sp = this.spec;
    if (r.mode !== 'normal') {
      if (m.mode !== 'normal') return ev;
      // the bonus ended
      if (this.state === 'normal') {
        if (this.hit(sp.bonus[r.mode])) this.win(ev, r.mode);
        else if (this.hit(sp.high?.afterBonus)) this.highLeft = Math.max(this.highLeft, this.pick(sp.high!.games));
      } else if (this.state === 'pre') this.reveal(ev); // the bonus cuts the 前兆 short
      else {
        this.state = 'prep'; // the bonus ended the high RT
        if (sp.bonusAdd[r.mode] > 0) {
          this.left += sp.bonusAdd[r.mode];
          ev.push({ type: 'add', games: sp.bonusAdd[r.mode] });
        }
      }
      this.sinceHit = 0;
      return ev;
    }
    const tag = r.entry >= 0 ? this.tagOf[r.entry] : undefined;
    if (this.state === 'normal') {
      this.sinceHit++;
      const high = this.highLeft > 0;
      if (high) this.highLeft--;
      if (tag && this.hit((high ? sp.high!.normal : sp.normal)[tag])) this.win(ev, 'role');
      else if (this.sinceHit >= sp.ceiling) this.win(ev, 'ceiling');
      else if (!high && tag && this.hit(sp.high?.up[tag])) this.highLeft = this.pick(sp.high!.games);
      return ev;
    }
    if (this.state === 'pre') {
      if (--this.preLeft <= 0) this.reveal(ev);
      return ev;
    }
    const a = tag ? sp.add[tag] : undefined;
    if (a && this.hit(a.chance)) {
      const g = this.pick(a.table);
      this.left += g;
      ev.push({ type: 'add', games: g });
    }
    if (this.state === 'art') {
      this.games++;
      if (--this.left <= 0) {
        if (this.hit(sp.continue)) {
          this.left = sp.setGames;
          ev.push({ type: 'setStart', set: ++this.set });
        } else {
          ev.push({ type: 'artEnd', sets: this.set, games: this.games });
          this.state = 'normal';
          this.sinceHit = 0;
          return ev;
        }
      }
    }
    const up = m.rt === sp.highRt;
    if (up && this.state === 'prep') {
      this.state = 'art';
      ev.push({ type: 'artStart', resumed: this.started });
      this.started = true;
    } else if (!up) this.state = 'prep'; // a bonus or a wrong order dropped the RT
    return ev;
  }

  private win(ev: ArtEvent[], reason: 'role' | 'BB' | 'RB' | 'ceiling'): void {
    const pre = this.spec.pre && (reason === 'role' || reason === 'ceiling') ? this.pick(this.spec.pre) : 0;
    this.set = 1;
    this.left = this.spec.setGames;
    this.games = 0;
    this.started = false;
    this.highLeft = 0;
    ev.push({ type: 'artWin', reason, pre });
    this.state = 'pre';
    this.preLeft = pre;
    if (pre <= 0) this.reveal(ev);
  }

  private reveal(ev: ArtEvent[]): void {
    this.state = 'prep';
    this.preLeft = 0;
    ev.push({ type: 'artReveal' });
  }

  private pick(table: [number, number][]): number {
    let v = this.rng.int(table.reduce((a, [, w]) => a + w, 0));
    for (const [g, w] of table) {
      if (v < w) return g;
      v -= w;
    }
    return table[table.length - 1][0];
  }
}

/**
 * How a player plays an ART machine. Everyone lines up a held bonus on sight.
 * - skilled: follows the navigation and never misses a small role by timing (upper bound)
 * - casual: follows the navigation, presses at random otherwise
 * - ignore: casual without following the navigation
 */
export type ArtPlayer = 'skilled' | 'casual' | 'ignore';

/** press position per reel that puts the role's symbol on the line, or a random one */
function aim(cm: CompiledMachine, roleIdx: number, reel: number, rng: Rng): number {
  const want = roleIdx >= 0 ? cm.reels.pattern[roleIdx][reel] : -1;
  const spots: number[] = [];
  if (want >= 0) cm.reels.sym[reel].forEach((s, i) => s === want && spots.push(i));
  return spots.length ? spots[rng.int(spots.length)] : rng.int(cm.reels.n);
}

export function playArt(m: Machine, art: ArtController, player: ArtPlayer, rng: Rng) {
  const cm = m.m;
  const held = m.held;
  const b = m.begin();
  const nav = player === 'ignore' ? null : art.nav(b.entry, b.mode);
  const order = nav ? ORDERS[nav[rng.int(nav.length)]] : ORDERS[0];
  let role = -1;
  if (b.mode === 'normal') {
    const drawn = b.entry >= 0 ? cm.normal.masks[b.entry] & ~cm.bonusMask : 0;
    if (player === 'skilled' && drawn) role = 31 - Math.clz32(drawn);
    else if (held) role = 31 - Math.clz32(held);
  }
  for (const r of order) m.stopReel(r, aim(cm, role, r, rng));
  const result = m.finish();
  return { result, nav, events: art.after(result, m) };
}

export interface ArtStats {
  setting: number;
  player: ArtPlayer;
  rate: number;
  /** 1 in x games outside bonuses */
  bb: number;
  rb: number;
  /** ART wins, 1 in x normal-state games, and their routes */
  firstHit: number;
  via: Record<'role' | 'BB' | 'RB' | 'ceiling', number>;
  /** counted games per ART, net per counted game, net per ART (preparation and bonuses inside included) */
  artGames: number;
  artNetPerGame: number;
  artNet: number;
  /** games of preparation per ART */
  prepGames: number;
  bbNet: number;
  rbNet: number;
  /** games played per 50 medals in the normal state */
  base50: number;
}

export function artStats(cm: CompiledMachine, setting: number, player: ArtPlayer, games: number, seed: number): ArtStats {
  const m = new Machine(cm, setting, new Rng(seed));
  const art = new ArtController(cm, setting, new Rng((seed ^ 0x5a5a5a5a) >>> 0));
  const prng = new Rng(seed ^ 0x13579bdf);
  const via = { role: 0, BB: 0, RB: 0, ceiling: 0 };
  const n = { in: 0, out: 0, lot: 0, normal: 0, normalNet: 0, art: 0, artNet: 0, prep: 0, runNet: 0, wins: 0, BB: 0, RB: 0, BBnet: 0, RBnet: 0 };
  for (let g = 0; g < games; g++) {
    const before = art.state;
    const held = m.held;
    const { result: r, events } = playArt(m, art, player, prng);
    const net = r.pay - r.bet;
    n.in += r.bet;
    n.out += r.pay;
    const plain = before === 'normal' || before === 'pre';
    if (!plain) n.runNet += net;
    if (r.mode !== 'normal') n[r.mode === 'BB' ? 'BBnet' : 'RBnet'] += net;
    else {
      n.lot++;
      if (m.mode !== 'normal') n[m.mode as 'BB' | 'RB']++;
      if (plain) {
        n.normal++;
        n.normalNet += net;
      } else if (before === 'prep') n.prep++;
      else if (!held) {
        n.art++;
        n.artNet += net;
      } else n.art++;
    }
    for (const e of events) if (e.type === 'artWin') (via[e.reason]++, n.wins++);
  }
  return {
    setting: setting + 1,
    player,
    rate: n.out / n.in,
    bb: n.lot / n.BB,
    rb: n.lot / n.RB,
    firstHit: n.normal / n.wins,
    via: { role: via.role / n.wins, BB: via.BB / n.wins, RB: via.RB / n.wins, ceiling: via.ceiling / n.wins },
    artGames: n.art / n.wins,
    artNetPerGame: n.artNet / n.art,
    artNet: n.runNet / n.wins,
    prepGames: n.prep / n.wins,
    bbNet: n.BBnet / n.BB,
    rbNet: n.RBnet / n.RB,
    base50: (50 * n.normal) / -n.normalNet,
  };
}
