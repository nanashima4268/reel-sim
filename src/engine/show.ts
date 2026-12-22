import { ORDERS } from './control.ts';
import type { AtController, AtEvent, PreTarget } from './at.ts';
import type { Machine } from './machine.ts';
import { Rng } from './rng.ts';

/**
 * Presentation lottery for AT machines (the "sub board"). It reads what the lottery and the AT
 * layer decided and never changes them; it owns its own random stream, and it is called in game
 * order (`lever` then `after` for every game), so the same seed and the same play give the same
 * presentation, also when a session is replayed from its log.
 *
 * Expectation tiers, low to high: 0 white, 1 blue, 2 yellow, 3 red, 4 gold, 5 rainbow (certain).
 */
export const TIERS = ['白', '青', '黄', '赤', '金', '虹'] as const;
export type Tier = 0 | 1 | 2 | 3 | 4 | 5;

/** Lever effects. `pick0`..`pick5` = the pickaxe cut-in by tier (`pick5` = certain). */
export const LEVER_FX = ['none', 'lantern', 'rock', 'quake', 'pick0', 'pick1', 'pick2', 'pick3', 'pick4', 'pick5'] as const;
export type LeverFx = (typeof LEVER_FX)[number];
/** First-stop ore lamp */
export const ORE = ['none', 'blue', 'red'] as const;
export type Ore = (typeof ORE)[number];

/** Weights over LEVER_FX, for a lose row and a win row */
export interface LeverRow {
  lose: number[];
  win: number[];
}

export interface ShowSpec {
  /** chance (0..1) of a fake 前兆 after a role with this tag that won nothing; `any` for every other game */
  fakePre: Record<string, number> & { any: number };
  fakeLength: [number, number][];
  /** share of fake 前兆 long enough for the 前兆 stage that end there quietly, without the 連続演出 */
  quietFake: number;
  /** chance the 前兆 stage turns into the upper stage, for real and fake 前兆 */
  deepUp: { real: number; fake: number };
  /** 連続演出 title tier weights (white..rainbow) */
  rushTitle: { real: number[]; fake: number[] };
  /** 連続演出: weights of 0..3 チャンスアップ in its three games. The more, the likelier the win; 3 never on a fake one */
  rushUps?: { real: number[]; fake: number[] };
  /**
   * Lever effects by context and lottery tag (`weak` = every tag without its own row).
   * normal: win = this game wins CZ/AT. pre: win = the 前兆 is real (or becomes real this game).
   * cz: win = the CZ succeeds this game. at: win = games are added this game.
   */
  lever: {
    normal: Record<string, LeverRow>;
    pre: Record<string, LeverRow>;
    cz: Record<string, LeverRow>;
    at: Record<string, LeverRow>;
  };
  /** first-stop ore lamp weights over ORE, by tag (`weak` for the rest) */
  ore: Record<string, number[]>;
  /** tags whose third stop always flashes (and no other tag does) */
  flash: string[];
  /** AT: chance an add is announced at the lever (先告知), and the add size shown in rainbow */
  atNotice: { chance: number; rainbowFrom: number };
  /** 継続ジャッジ on the last game of a set: tier weights when the AT continues / ends */
  judge: { cont: number[]; end: number[] };
  /** pause before an outcome is shown, ms [min, max] */
  hold: {
    pre: [number, number];
    cz: [number, number];
    judge: [number, number];
    /** before an add, by its games: the first row with `from` games or fewer counts (largest first). Without it: no pause */
    add?: { from: number; ms: [number, number] }[];
  };
  /** games per normal-state scene before the Director picks the next one */
  sceneGames: number;
  scenes: number;
  /** scene weights in 低確 / 高確 (the only hint of 高確); omit to pick evenly */
  highScene?: { low: number[]; high: number[] };
  /** AT end screens with weights per setting (any total) and the lowest setting each allows */
  endScreens: { id: string; name: string; hint: string; min: number; w: number[] }[];
}

export type PrePhase = 'pre' | 'deep' | 'deep2' | 'rush' | 'shot';

/** What the LCD shows for the stretch the player is in (read at the lever and between games). */
export type Stage =
  | { kind: 'normal'; scene: number }
  /** 前兆 (real or fake: the screen must not tell them apart beyond the designed tiers) */
  | { kind: 'pre'; phase: PrePhase; left: number; total: number; step: number; title: Tier; ups: number }
  | { kind: 'cz'; left: number; games: number }
  /** judge = 継続ジャッジ step 1..3 (0 = none) */
  | { kind: 'at'; judge: number };

/** The presentation of one game, decided at the lever. */
export interface LeverShow {
  fx: LeverFx;
  ore: Ore;
  /** third-stop flash */
  flash: boolean;
  /** 連続演出: a チャンスアップ comes at this game's first stop */
  up: boolean;
  /** AT: lever-time add notice tier (3 red, 5 rainbow), -1 for none */
  notice: number;
  /** 継続ジャッジ tier on the last game of a set, -1 for none */
  judgeTier: number;
}

/** What is shown after the third stop of a game. */
export type Outcome =
  | { kind: 'preWin'; target: PreTarget; hold: number }
  | { kind: 'preFail'; quiet: boolean; hold: number }
  /** a 連続演出 that a real 前兆 took over: it goes on */
  | { kind: 'preGoOn'; hold: number }
  | { kind: 'czWin'; hold: number }
  | { kind: 'czFail'; hold: number }
  | { kind: 'add'; games: number; tier: number; hold: number }
  | { kind: 'cont'; set: number; hold: number }
  | { kind: 'end'; screen: string; hold: number }
  | { kind: 'limit'; screen: string | null };

export interface AfterShow {
  outcomes: Outcome[];
  /** AT end screen id when an AT ended this game */
  screen: string | null;
}

const NO_LEVER: LeverShow = { fx: 'none', ore: 'none', flash: false, up: false, notice: -1, judgeTier: -1 };

/** which of the three games of a 連続演出 bring a チャンスアップ (bits), drawn by weights of 0..3 of them */
export function drawUps(rng: Rng, w?: number[]): number {
  if (!w) return 0;
  let v = rng.int(w.reduce((a, b) => a + b, 0));
  let n = 0;
  while (v >= w[n]) v -= w[n++];
  // which games: n of the three, each choice as likely
  let bits = 0;
  for (let left = 3, i = 0; i < 3; i++, left--) if (rng.int(left) < n) (bits |= 1 << i), n--;
  return bits;
}

/** how many of them came before game `step` (1..3) */
export function upsBefore(bits: number, step: number): number {
  let n = 0;
  for (let i = 0; i < step - 1; i++) n += (bits >> i) & 1;
  return n;
}

export class Director {
  stage: Stage = { kind: 'normal', scene: 0 };
  /** the normal scene last picked: the screen keeps it until a 前兆 shows itself */
  scene = 0;
  readonly rng: Rng;
  readonly spec: ShowSpec;
  readonly setting: number;
  /** for tools and tests only (the screen must not read it): the last lever's context and truth */
  lastLever: { ctx: 'normal' | 'pre' | 'cz' | 'at'; tag: string; hit: boolean } | null = null;
  /** for tools and tests only: whether the running 前兆 is real */
  realPre = false;

  private fakeLeft = 0;
  private fakeTotal = 0;
  private quiet = false;
  private up = false;
  private title: Tier = 0;
  /** which of the three games of the 連続演出 bring a チャンスアップ (bits), from a stream of its own */
  private ups = 0;
  private readonly upRng: Rng;
  /** the pause before an add, from a stream of its own as well */
  private readonly addRng: Rng;
  private sceneLeft = 0;
  private lever0: LeverShow = NO_LEVER;

  constructor(spec: ShowSpec, setting: number, seed: number) {
    this.spec = spec;
    this.setting = setting;
    this.rng = new Rng(seed);
    this.upRng = new Rng((seed ^ 0x3c3c3c3c) >>> 0);
    this.addRng = new Rng((seed ^ 0x69696969) >>> 0);
    this.sceneLeft = spec.sceneGames;
  }

  /**
   * At the lever: `tag` = the drawn lottery tag, `peek` = AtController.peek() for this game.
   * Call for every game, bonus games included (they get no effects).
   */
  lever(at: AtController, tag: string | undefined, mode: string, peek: AtEvent[]): LeverShow {
    this.lastLever = null;
    if (mode !== 'normal') return (this.lever0 = NO_LEVER);
    const t = tag ?? 'none';
    const sp = this.spec;
    const ore = ORE[this.pickW(sp.ore[t] ?? sp.ore.weak)];
    const flash = sp.flash.includes(t);
    let ctx: 'normal' | 'pre' | 'cz' | 'at';
    let hit: boolean;
    let notice = -1;
    let judgeTier = -1;
    const wins = peek.some((e) => e.type === 'preStart' || e.type === 'czStart' || e.type === 'atStart');
    if (at.state === 'cz') {
      ctx = 'cz';
      hit = peek.some((e) => e.type === 'czEnd' && e.success);
    } else if (at.state === 'at') {
      ctx = 'at';
      const add = peek.find((e) => e.type === 'add');
      hit = !!add;
      if (add && this.rng.u16() < Math.round(sp.atNotice.chance * 65536)) notice = add.games >= sp.atNotice.rainbowFrom ? 5 : 3;
      if (!add && at.gapLeft === 0 && at.setLeft === 1) {
        const cont = peek.some((e) => e.type === 'setStart');
        const end = peek.some((e) => e.type === 'atEnd');
        if (cont || end) judgeTier = this.pickW(cont ? sp.judge.cont : sp.judge.end);
      }
    } else if (this.stage.kind === 'pre') {
      ctx = 'pre';
      hit = at.state === 'pre' || wins;
    } else {
      ctx = 'normal';
      hit = wins;
    }
    const rows = sp.lever[ctx];
    const row = rows[t] ?? rows.weak;
    const fx = LEVER_FX[this.pickW(hit ? row.win : row.lose)];
    this.lastLever = { ctx, tag: t, hit };
    return (this.lever0 = { fx, ore, flash, up: this.stage.kind === 'pre' && this.stage.phase === 'rush' && !!(this.ups & (1 << (this.stage.step - 1))), notice, judgeTier });
  }

  /** After AtController.after(): `tag` = the game's lottery tag (undefined for none), `events` = what the AT layer did. */
  after(at: AtController, tag: string | undefined, events: AtEvent[], mode = 'normal'): AfterShow {
    const sp = this.spec;
    const out: Outcome[] = [];
    let screen: string | null = null;
    const has = (t: AtEvent['type']) => events.some((e) => e.type === t);
    const prev = this.stage;
    for (const e of events) {
      if (e.type === 'czEnd') out.push(e.success ? { kind: 'czWin', hold: this.hold(sp.hold.cz) } : { kind: 'czFail', hold: this.hold(sp.hold.cz) });
      else if (e.type === 'add') out.push({ kind: 'add', games: e.games, tier: this.lever0.notice >= 0 ? this.lever0.notice : e.games >= sp.atNotice.rainbowFrom ? 5 : 3, hold: this.addHold(e.games) });
      else if (e.type === 'setStart' && e.set > 1) out.push({ kind: 'cont', set: e.set, hold: this.hold(sp.hold.judge) });
      else if (e.type === 'atEnd') {
        screen = this.pickEnd();
        out.push({ kind: 'end', screen, hold: this.hold(sp.hold.judge) });
      } else if (e.type === 'zoneEnd' && e.reason === 'limit') out.push({ kind: 'limit', screen });
    }
    this.lever0 = NO_LEVER;

    if (at.state === 'pre') {
      // a real 前兆: started this game, possibly taking over a running fake one
      const started = has('preStart');
      if (started) {
        if (prev.kind === 'pre' && this.fakeLeft > 0) {
          if (prev.phase === 'rush' || prev.phase === 'shot') out.push({ kind: 'preGoOn', hold: this.hold(sp.hold.pre) });
          this.fakeLeft = 0;
        } else {
          this.up = this.chance(sp.deepUp.real);
          this.title = this.pickW(sp.rushTitle.real) as Tier;
          this.ups = drawUps(this.upRng, sp.rushUps?.real);
        }
        this.realPre = true;
      }
      this.stage = this.preStage(at.preLeft, started ? at.preLeft : prev.kind === 'pre' ? Math.max(prev.total, at.preLeft) : at.preLeft, prev);
      return { outcomes: out, screen };
    }
    if (this.realPre && (has('czStart') || has('atStart'))) {
      const start = events.find((e) => e.type === 'czStart' || e.type === 'atStart')!;
      const target: PreTarget = start.type === 'czStart' ? 'cz' : start.reason === 'ceiling' ? 'ceiling' : 'direct';
      out.unshift({ kind: 'preWin', target, hold: this.hold(sp.hold.pre) });
    }
    this.realPre = false;
    if (at.state === 'cz') {
      this.fakeLeft = 0;
      this.stage = { kind: 'cz', left: at.czLeft, games: at.spec.cz.games };
    } else if (at.state === 'at') {
      this.fakeLeft = 0;
      const judge = at.gapLeft === 0 && at.setLeft <= 3 ? 4 - at.setLeft : 0;
      this.stage = { kind: 'at', judge };
    } else if (this.fakeLeft > 0) {
      // a running fake 前兆
      this.fakeLeft--;
      if (this.fakeLeft === 0 || (this.quiet && this.fakeLeft === 3)) {
        out.push({ kind: 'preFail', quiet: this.fakeLeft > 0, hold: this.hold(sp.hold.pre) });
        this.fakeLeft = 0;
        this.stage = this.normalStage(at);
      } else this.stage = this.preStage(this.fakeLeft, this.fakeTotal, prev);
    } else {
      const won = has('czStart') || has('atStart') || has('preStart');
      const chance = tag && tag in sp.fakePre ? sp.fakePre[tag] : sp.fakePre.any;
      if (mode === 'normal' && !won && at.state === 'normal' && this.rng.u16() < Math.round(chance * 65536)) {
        this.fakeTotal = this.fakeLeft = this.pick(sp.fakeLength);
        this.quiet = this.fakeTotal >= 7 && this.chance(sp.quietFake);
        this.up = this.chance(sp.deepUp.fake);
        this.title = this.pickW(sp.rushTitle.fake) as Tier;
        this.ups = drawUps(this.upRng, sp.rushUps?.fake);
        this.stage = this.preStage(this.fakeLeft, this.fakeTotal, prev);
      } else this.stage = this.normalStage(at);
    }
    return { outcomes: out, screen };
  }

  /** the stage for the next game of a 前兆 with `left` games to go (including the next one) */
  private preStage(left: number, total: number, prev: Stage): Stage {
    let phase: PrePhase;
    if (total <= 3) phase = left === 1 ? 'shot' : 'pre';
    else if (left <= 3) phase = 'rush';
    else if (left <= 6) phase = this.up ? 'deep2' : 'deep';
    else phase = 'pre';
    // a 前兆 that a real one took over never steps back out of its stage
    if (prev.kind === 'pre' && phase === 'pre' && prev.phase !== 'pre') phase = prev.phase === 'deep2' || this.up ? 'deep2' : 'deep';
    const step = phase === 'rush' ? 4 - left : 0;
    return { kind: 'pre', phase, left, total, step, title: this.title, ups: upsBefore(this.ups, step) };
  }

  private normalStage(at: AtController): Stage {
    const scene = this.stage.kind === 'normal' ? this.stage.scene : 0;
    this.scene = scene;
    if (--this.sceneLeft > 0) return { kind: 'normal', scene };
    this.sceneLeft = this.spec.sceneGames;
    const w = this.spec.highScene;
    this.scene = w ? this.pickW(at.highLeft > 0 ? w.high : w.low) : this.rng.int(this.spec.scenes);
    return { kind: 'normal', scene: this.scene };
  }

  private addHold(games: number): number {
    const row = this.spec.hold.add?.find((x) => games >= x.from);
    if (!row) return 0;
    const [a, b] = row.ms;
    return a + this.addRng.int(b - a + 1);
  }

  private hold([a, b]: [number, number]): number {
    return a + this.rng.int(b - a + 1);
  }

  private chance(p: number): boolean {
    return this.rng.u16() < Math.round(p * 65536);
  }

  private pickEnd(): string {
    const table = this.spec.endScreens.map((s) => [s.id, s.w[this.setting]] as [string, number]);
    return this.pick(table);
  }

  /** index into a weight list */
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

export interface ShowGame {
  lever: LeverShow;
  after: AfterShow;
  nav: number[] | null;
  events: AtEvent[];
  result: ReturnType<Machine['finish']>;
  tag: string | undefined;
  stateBefore: string;
}

/**
 * One game of an AT machine with its presentation, the way the cabinet plays it: lever (lottery,
 * peek, presentation), stops (following the navigation, else left to right, random timing), end.
 */
export function playShow(m: Machine, at: AtController, dir: Director, tagOf: (string | undefined)[], rng: Rng): ShowGame {
  const stateBefore = at.state;
  const b = m.begin();
  const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
  const lever = dir.lever(at, tag, b.mode, at.peek(b.entry, b.mode));
  const nav = at.nav(b.entry, b.mode);
  const order = nav ? ORDERS[nav[rng.int(nav.length)]] : ORDERS[0];
  const n = m.m.reels.n;
  for (const r of order) m.stopReel(r, rng.int(n));
  const result = m.finish();
  const events = at.after(result);
  const after = dir.after(at, tag, events, result.mode);
  return { lever, after, nav, events, result, tag, stateBefore };
}
