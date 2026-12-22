import type { ArtController, ArtEvent } from './art.ts';
import { ORDERS } from './control.ts';
import type { Machine } from './machine.ts';
import { Rng } from './rng.ts';
import { drawUps, type LeverRow, type PrePhase, type Tier, upsBefore } from './show.ts';

/**
 * Presentation lottery of machine #3 (docs/specs/presentation-m3.md): bonus + ART. Like `Director` it reads what the
 * lottery and the ART layer decided, never changes them, owns its own random stream, and is called in game order
 * (`lever` then `after` for every game, bonus games included).
 */

/**
 * Lever effects: lanterns swaying (weak), the drum (a rare role), dark with a bell (strong), and the fox-mask cut-in by tier
 * (`mask0`..`mask5` white..rainbow, `mask5` = certain).
 */
export const FOX_FX = ['none', 'lantern', 'drum', 'dark', 'mask0', 'mask1', 'mask2', 'mask3', 'mask4', 'mask5'] as const;
export type FoxFx = (typeof FOX_FX)[number];
/** first-stop lantern colour */
export const LAMP = ['none', 'blue', 'red'] as const;
export type Lamp = (typeof LAMP)[number];
/** how far the mask boards go before a result: not at all (LCD only), one side, both with a narrow gap */
export const STEPS = ['none', 'half', 'gap'] as const;
export type MaskStep = (typeof STEPS)[number];

export interface FoxShowSpec {
  /** chance (0..1) of a fake 前兆 after a game with this tag that won nothing; `any` for every other tag */
  fakePre: Record<string, number> & { any: number };
  fakeLength: [number, number][];
  /** share of fake 前兆 of 7 games or more that end quietly in the 前兆 stage, without the 連続演出 */
  quietFake: number;
  /** chance the 前兆 stage turns into the upper stage */
  deepUp: { real: number; fake: number };
  /** 連続演出 title tier weights */
  rushTitle: { real: number[]; fake: number[] };
  /** 連続演出 of 3 games: weights of 0..3 チャンスアップ. The more, the likelier the win; 3 never on a fake one */
  rushUps: { real: number[]; fake: number[] };
  /**
   * Lever effects by context and tag (`weak` = every tag without a row). normal: win = a bonus or ART is won this game.
   * pre: win = the 前兆 is real or a win comes this game. art (prep and ART): win = a bonus or an add this game.
   */
  lever: { normal: Record<string, LeverRow>; pre: Record<string, LeverRow>; art: Record<string, LeverRow> };
  /** first-stop lantern weights over LAMP, by tag (`weak` for the rest) */
  lamp: Record<string, number[]>;
  /** tags whose third stop always flashes (and no other tag does) */
  flash: string[];
  /** bonus announcement: weights of lever / third stop / a short 連続演出 (from the plain normal state), and lever / stop elsewhere */
  bonus: { plain: [number, number, number]; other: [number, number] };
  /** length of the bonus 連続演出, [games, weight][]: 1 = one shot, 3 = the 3-game 連続演出 */
  bonusRush: [number, number][];
  /** step of the mask boards before a result, weights over STEPS, when it is a win / a loss */
  mask: { pre: { win: number[]; lose: number[] }; battle: { win: number[]; lose: number[] } };
  /** ART: chance an add is announced at the lever, and the add shown in rainbow */
  artNotice: { chance: number; rainbowFrom: number };
  /** the battle's last game: tier weights when the ART goes on / ends */
  judge: { cont: number[]; end: number[] };
  /** pause before a result, ms [min, max] */
  hold: { pre: [number, number]; battle: [number, number]; stop: [number, number] };
  sceneGames: number;
  /** normal-state scene weights in 低確 / 高確 (夜店通り, 鎮守の森) */
  highScene: { low: number[]; high: number[] };
  /** fox fires after a rare role: shown for `games` games, count weights (1..3) in 低確 / 高確 */
  fires: { tags: string[]; games: number; low: number[]; high: number[] };
}

export type FoxStage =
  | { kind: 'normal'; scene: number; fires: number }
  /** 前兆 (an ART, a bonus or fake: the screen must not tell them apart beyond the designed tiers) */
  | { kind: 'pre'; phase: PrePhase; left: number; total: number; step: number; title: Tier; ups: number }
  /** a bonus is announced and waits to be lined up */
  | { kind: 'held' }
  | { kind: 'bonus' }
  /** ART won, its RT not reached yet (no navigation) */
  | { kind: 'prep' }
  /** battle = the set's battle, game 1..3 (0 = none) */
  | { kind: 'art'; battle: number };

export interface FoxLever {
  fx: FoxFx;
  lamp: Lamp;
  flash: boolean;
  /** 連続演出: a チャンスアップ comes at this game's first stop */
  up: boolean;
  /** the mask boards close at the lever: a bonus announced now */
  close: boolean;
  /** ART add announced at the lever: tier 3 red, 5 rainbow; -1 none */
  notice: number;
  /** the battle's last game: tier, -1 none */
  judgeTier: number;
}

export type FoxOutcome =
  | { kind: 'preWin'; target: 'art' | 'bonus'; step: MaskStep; hold: number }
  | { kind: 'preFail'; quiet: boolean; step: MaskStep; hold: number }
  /** a fake 前兆 taken over by a real one: it goes on */
  | { kind: 'preGoOn'; hold: number }
  /** a bonus announced at the lever (boards already closed) or after the third stop */
  | { kind: 'bonus'; at: 'lever' | 'stop'; hold: number }
  /** ART announced without a 前兆: at a bonus's end, or while a bonus waits */
  | { kind: 'artWin'; hold: number }
  | { kind: 'add'; games: number; tier: number }
  | { kind: 'cont'; set: number; step: MaskStep; hold: number }
  | { kind: 'end'; sets: number; games: number; step: MaskStep; hold: number };

/** what the game did besides the ART layer's events */
export interface FoxGame {
  /** mode the game was played in */
  mode: string;
  /** machine mode for the next game (a bonus lined up this game, or still running) */
  next: string;
  /** a bonus was drawn this game */
  newBonus: boolean;
}

const NO_LEVER: FoxLever = { fx: 'none', lamp: 'none', flash: false, up: false, close: false, notice: -1, judgeTier: -1 };
type Route = 'lever' | 'stop' | 'rush';

export class FoxDirector {
  stage: FoxStage = { kind: 'normal', scene: 0, fires: 0 };
  readonly rng: Rng;
  readonly spec: FoxShowSpec;
  /** for tools and tests only (the screen must not read them) */
  lastLever: { ctx: 'normal' | 'pre' | 'art'; tag: string; hit: boolean } | null = null;
  /** for tools and tests only: what the running 前兆 is */
  truth: 'fake' | 'art' | 'bonus' | null = null;
  /** fox fires lit by the last game (0 = none), and the scene it picked (-1 = none picked): both are on the screen */
  firesDrawn = 0;
  sceneDrawn = -1;

  private fakeLeft = 0;
  private fakeTotal = 0;
  private quiet = false;
  private up = false;
  private title: Tier = 0;
  /** the games of the 連続演出 with a チャンスアップ (bits), from a stream of its own */
  private ups = 0;
  private readonly upRng: Rng;
  private sceneLeft: number;
  private firesLeft = 0;
  private fires = 0;
  /** the drawn bonus: how it is announced, and whether it has been */
  private route: Route | null = null;
  private announced = false;
  private rushLeft = 0;
  private rushTotal = 0;
  private lever0: FoxLever = NO_LEVER;

  constructor(spec: FoxShowSpec, seed: number) {
    this.spec = spec;
    this.rng = new Rng(seed);
    this.upRng = new Rng((seed ^ 0x3c3c3c3c) >>> 0);
    this.sceneLeft = spec.sceneGames;
  }

  /** At the lever: `peek` = ArtController.peek() for this game. */
  lever(art: ArtController, tag: string | undefined, mode: string, peek: ArtEvent[], newBonus: boolean): FoxLever {
    this.lastLever = null;
    if (mode !== 'normal') return (this.lever0 = NO_LEVER);
    const sp = this.spec;
    const t = tag ?? 'none';
    const lamp = LAMP[this.pickW(sp.lamp[t] ?? sp.lamp.weak)];
    const flash = sp.flash.includes(t);
    if (newBonus) {
      const plain = this.stage.kind === 'normal' && art.state === 'normal';
      this.route = plain ? (['lever', 'stop', 'rush'] as const)[this.pickW(sp.bonus.plain)] : (['lever', 'stop'] as const)[this.pickW(sp.bonus.other)];
      this.announced = false;
    }
    if (this.stage.kind === 'held' || this.stage.kind === 'bonus') return (this.lever0 = { ...NO_LEVER, lamp, flash });
    const ctx = art.state === 'prep' || art.state === 'art' ? 'art' : this.stage.kind === 'pre' ? 'pre' : 'normal';
    const won = newBonus || peek.some((e) => e.type === 'artWin');
    const hit = ctx === 'art' ? newBonus || peek.some((e) => e.type === 'add') : ctx === 'pre' ? this.truth !== 'fake' || won : won;
    let notice = -1;
    let judgeTier = -1;
    if (ctx === 'art') {
      const add = peek.find((e) => e.type === 'add');
      if (add && this.chance(sp.artNotice.chance)) notice = add.games >= sp.artNotice.rainbowFrom ? 5 : 3;
      const cont = peek.some((e) => e.type === 'setStart');
      if (cont || peek.some((e) => e.type === 'artEnd')) judgeTier = this.pickW(cont ? sp.judge.cont : sp.judge.end);
    }
    const close = newBonus && this.route === 'lever';
    const rows = sp.lever[ctx];
    const row = rows[t] ?? rows.weak;
    const fx: FoxFx = close ? 'mask5' : FOX_FX[this.pickW(hit ? row.win : row.lose)];
    this.lastLever = { ctx, tag: t, hit };
    return (this.lever0 = { fx, lamp, flash, up: !close && this.stage.kind === 'pre' && this.stage.phase === 'rush' && !!(this.ups & (1 << (this.stage.step - 1))), close, notice, judgeTier });
  }

  /** After ArtController.after(). */
  after(art: ArtController, tag: string | undefined, events: ArtEvent[], g: FoxGame): FoxOutcome[] {
    const sp = this.spec;
    const out: FoxOutcome[] = [];
    const has = (t: ArtEvent['type']) => events.some((e) => e.type === t);
    const prev = this.stage;
    const lever = this.lever0;
    this.firesDrawn = 0;
    this.sceneDrawn = -1;
    this.lever0 = NO_LEVER;
    for (const e of events) {
      if (e.type === 'add') out.push({ kind: 'add', games: e.games, tier: lever.notice >= 0 ? lever.notice : e.games >= sp.artNotice.rainbowFrom ? 5 : 3 });
      else if (e.type === 'setStart') out.push({ kind: 'cont', set: e.set, step: this.step(sp.mask.battle.win), hold: this.hold(sp.hold.battle) });
      else if (e.type === 'artEnd') out.push({ kind: 'end', sets: e.sets, games: e.games, step: this.step(sp.mask.battle.lose), hold: this.hold(sp.hold.battle) });
    }

    // a bonus lined up this game, or a bonus game
    if (g.next !== 'normal') {
      if (g.mode === 'normal') this.clearPre();
      this.route = null;
      this.announced = false;
      this.stage = { kind: 'bonus' };
      return out;
    }
    if (g.mode !== 'normal') {
      // the bonus ended: an ART won by it, or cut short by it, is announced now
      if (has('artReveal')) out.push({ kind: 'artWin', hold: this.hold(sp.hold.stop) });
      if (this.truth === 'art') this.truth = null;
      this.stage = this.settled(art, prev);
      return out;
    }

    // a bonus drawn this game
    if (g.newBonus) {
      if (this.route === 'rush') {
        // the 連続演出 runs from the next game, as every 前兆 does
        this.clearPre();
        this.rushTotal = this.rushLeft = this.pick(sp.bonusRush);
        this.title = this.pickW(sp.rushTitle.real) as Tier;
        this.ups = drawUps(this.upRng, sp.rushUps.real);
        this.truth = 'bonus';
        this.firesLeft = 0;
        this.stage = this.preStage(this.rushLeft, this.rushTotal, prev);
        return out;
      } else {
        out.push({ kind: 'bonus', at: this.route === 'lever' ? 'lever' : 'stop', hold: this.hold(sp.hold.stop) });
        this.announced = true;
        this.clearPre();
      }
    }
    // an ART 前兆 that ran out while a bonus waits
    if (has('artReveal') && (this.announced || this.rushLeft > 0)) {
      out.push({ kind: 'artWin', hold: this.hold(sp.hold.stop) });
      if (this.truth === 'art') this.truth = null;
    }

    if (this.announced) {
      this.stage = { kind: 'held' };
      return out;
    }
    if (this.rushLeft > 0) {
      if (--this.rushLeft === 0) {
        out.push({ kind: 'preWin', target: 'bonus', step: this.step(sp.mask.pre.win), hold: this.hold(sp.hold.pre) });
        this.announced = true;
        this.truth = null;
        this.stage = { kind: 'held' };
      } else this.stage = this.preStage(this.rushLeft, this.rushTotal, prev);
      return out;
    }

    if (art.state === 'pre') {
      if (has('artWin')) {
        if (this.fakeLeft > 0) {
          if (prev.kind === 'pre' && (prev.phase === 'rush' || prev.phase === 'shot')) out.push({ kind: 'preGoOn', hold: this.hold(sp.hold.pre) });
          this.fakeLeft = 0;
        } else {
          this.up = this.chance(sp.deepUp.real);
          this.title = this.pickW(sp.rushTitle.real) as Tier;
          this.ups = drawUps(this.upRng, sp.rushUps.real);
        }
        this.truth = 'art';
        this.firesLeft = 0;
      }
      const total = !has('artWin') && prev.kind === 'pre' ? Math.max(prev.total, art.preLeft) : art.preLeft;
      this.stage = this.preStage(art.preLeft, total, prev);
      return out;
    }
    if (this.truth === 'art' && has('artReveal')) out.push({ kind: 'preWin', target: 'art', step: this.step(sp.mask.pre.win), hold: this.hold(sp.hold.pre) });
    if (this.truth === 'art') this.truth = null;

    if (art.state !== 'normal') {
      this.clearPre();
      this.stage = this.settled(art, prev);
      return out;
    }
    if (this.fakeLeft > 0) {
      this.fakeLeft--;
      if (this.fakeLeft === 0 || (this.quiet && this.fakeLeft === 3)) {
        const quiet = this.fakeLeft > 0;
        out.push({ kind: 'preFail', quiet, step: quiet ? 'none' : this.step(sp.mask.pre.lose), hold: this.hold(sp.hold.pre) });
        this.clearPre();
        this.stage = this.normalStage(art);
      } else this.stage = this.preStage(this.fakeLeft, this.fakeTotal, prev);
      return out;
    }
    const chance = tag && tag in sp.fakePre ? sp.fakePre[tag] : sp.fakePre.any;
    if (!has('artWin') && this.chance(chance)) {
      this.fakeTotal = this.fakeLeft = this.pick(sp.fakeLength);
      this.quiet = this.fakeTotal >= 7 && this.chance(sp.quietFake);
      this.up = this.chance(sp.deepUp.fake);
      this.title = this.pickW(sp.rushTitle.fake) as Tier;
      this.ups = drawUps(this.upRng, sp.rushUps.fake);
      this.truth = 'fake';
      this.firesLeft = 0;
      this.stage = this.preStage(this.fakeLeft, this.fakeTotal, prev);
      return out;
    }
    if (tag && sp.fires.tags.includes(tag)) {
      this.firesLeft = sp.fires.games;
      this.fires = this.firesDrawn = 1 + this.pickW(art.highLeft > 0 ? sp.fires.high : sp.fires.low);
    }
    this.stage = this.normalStage(art);
    return out;
  }

  private clearPre() {
    this.fakeLeft = 0;
    this.rushLeft = 0;
    if (this.truth !== 'art') this.truth = null;
  }

  /** prep / ART / normal after a bonus or a result */
  private settled(art: ArtController, prev: FoxStage): FoxStage {
    if (art.state === 'prep') return { kind: 'prep' };
    if (art.state === 'art') return { kind: 'art', battle: art.left <= 3 ? 4 - art.left : 0 };
    if (art.state === 'pre') return this.preStage(art.preLeft, art.preLeft, prev);
    return this.normalStage(art);
  }

  /** the stage for the next game of a 前兆 with `left` games to go (the next one included) */
  private preStage(left: number, total: number, prev: FoxStage): FoxStage {
    let phase: PrePhase;
    if (total <= 3) phase = left === 1 ? 'shot' : total === 3 ? 'rush' : 'pre';
    else if (left <= 3) phase = 'rush';
    else if (left <= 6) phase = this.up ? 'deep2' : 'deep';
    else phase = 'pre';
    // a 前兆 a real one took over never steps back out of its stage
    if (prev.kind === 'pre' && phase === 'pre' && prev.phase !== 'pre' && prev.phase !== 'shot') phase = prev.phase === 'deep2' || this.up ? 'deep2' : 'deep';
    const step = phase === 'rush' ? 4 - left : 0;
    return { kind: 'pre', phase, left, total, step, title: this.title, ups: upsBefore(this.ups, step) };
  }

  private normalStage(art: ArtController): FoxStage {
    const scene = this.stage.kind === 'normal' ? this.stage.scene : 0;
    const fires = this.firesLeft > 0 ? this.fires : 0;
    if (this.firesLeft > 0) this.firesLeft--;
    if (--this.sceneLeft > 0) return { kind: 'normal', scene, fires };
    this.sceneLeft = this.spec.sceneGames;
    const w = this.spec.highScene;
    this.sceneDrawn = this.pickW(art.highLeft > 0 ? w.high : w.low);
    return { kind: 'normal', scene: this.sceneDrawn, fires };
  }

  private step(w: number[]): MaskStep {
    return STEPS[this.pickW(w)];
  }

  private hold([a, b]: [number, number]): number {
    return a + this.rng.int(b - a + 1);
  }

  private chance(p: number): boolean {
    return this.rng.u16() < Math.round(p * 65536);
  }

  private pickW(w: number[]): number {
    return this.pick(w.map((x, i) => [i, x] as [number, number]));
  }

  private pick<T>(table: [T, number][]): T {
    const total = table.reduce((a, [, w]) => a + w, 0);
    let v = this.rng.int(total);
    for (const [x, w] of table) {
      if (v < w) return x;
      v -= w;
    }
    return table[table.length - 1][0];
  }
}

export interface FoxShowGame {
  lever: FoxLever;
  outcomes: FoxOutcome[];
  nav: number[] | null;
  events: ArtEvent[];
  result: ReturnType<Machine['finish']>;
  tag: string | undefined;
  stateBefore: string;
  newBonus: boolean;
}

/**
 * One game of machine #3 with its presentation, the way the cabinet plays it: lever (lottery, peek, presentation),
 * stops (following the navigation; a held bonus is lined up once it is announced, else random timing), end.
 */
export function playFox(m: Machine, art: ArtController, dir: FoxDirector, tagOf: (string | undefined)[], rng: Rng): FoxShowGame {
  const stateBefore = art.state;
  const cm = m.m;
  const b = m.begin();
  const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
  const newBonus = b.newBonus !== 0;
  const lever = dir.lever(art, tag, b.mode, art.peek(b.entry, b.mode), newBonus);
  const nav = art.nav(b.entry, b.mode);
  const order = nav ? ORDERS[nav[rng.int(nav.length)]] : ORDERS[0];
  // the player lines up a bonus once told
  const want = dir.stage.kind === 'held' && m.held ? 31 - Math.clz32(m.held) : -1;
  for (const r of order) {
    const spots: number[] = [];
    if (want >= 0) cm.reels.sym[r].forEach((s, i) => s === cm.reels.pattern[want][r] && spots.push(i));
    m.stopReel(r, spots.length ? spots[rng.int(spots.length)] : rng.int(cm.reels.n));
  }
  const result = m.finish();
  const events = art.after(result, m);
  const outcomes = dir.after(art, tag, events, { mode: result.mode, next: m.mode, newBonus });
  return { lever, outcomes, nav, events, result, tag, stateBefore, newBonus };
}
