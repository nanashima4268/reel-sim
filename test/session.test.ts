import { describe, expect, test } from 'vitest';
import { AtController } from '../src/engine/at.ts';
import { ORDERS } from '../src/engine/control.ts';
import { type AtGame, emptyTally, estimateAt, tallyGame } from '../src/engine/estimate-at.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { Director } from '../src/engine/show.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';

const cm0 = new CompiledMachine(makeM2Form(M2));
const cm = cm0;
const tagOf = cm.spec.lottery.map((e) => e.tag);

/** One sitting at machine #2, wired the way src/front/main.ts wires it (same streams, same call order). */
class Sitting {
  readonly m: Machine;
  readonly at: AtController;
  readonly dir: Director;
  readonly tally = emptyTally();
  readonly screens: string[] = [];
  log = '';
  /** the last game as the tally got it */
  last!: AtGame;

  constructor(setting: number, seed: number, cm = cm0) {
    this.m = new Machine(cm, setting, new Rng(seed));
    this.at = new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0));
    this.dir = new Director(M2_SHOW, setting, (seed ^ 0x0f0f0f0f) >>> 0);
  }

  /** `presses` = [reel, index] x3, or a function that picks them once the navigation is known */
  game(presses: (nav: number[] | null) => [number, number][]): string {
    const b = this.m.begin();
    const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
    const lever = this.dir.lever(this.at, tag, b.mode, this.at.peek(b.entry, b.mode));
    const nav = this.at.nav(b.entry, b.mode);
    for (const [r, i] of presses(nav)) {
      this.m.stopReel(r, i);
      this.log += r.toString(36) + i.toString(36);
    }
    const res = this.m.finish();
    const before = this.at.state;
    const stage = this.dir.stage.kind;
    const ev = this.at.after(res);
    const shown = this.dir.after(this.at, tag, ev, res.mode);
    this.last = { before, mode: res.mode, tag, order: res.order, events: ev, stage: [stage, this.dir.stage.kind], screen: shown.screen };
    tallyGame(this.tally, this.m.m.spec.at!, M2_SHOW, this.last);
    if (shown.screen) this.screens.push(shown.screen);
    return JSON.stringify([res, lever, nav, ev, shown, this.dir.stage]);
  }

  /** everything that decides the rest of the session, random streams included */
  state(): string {
    const { cm: _c, spec: _s, ...at } = this.at as unknown as Record<string, unknown>;
    const { spec: _d, ...dir } = this.dir as unknown as Record<string, unknown>;
    return JSON.stringify([this.m.mode, this.m.held, at, dir, this.tally, this.screens]);
  }
}

/** follows the navigation most of the time, otherwise any order; any timing */
const player = (rng: Rng) => (nav: number[] | null): [number, number][] => {
  const order = nav && rng.int(10) > 0 ? ORDERS[nav[0]] : ORDERS[rng.int(6)];
  return order.map((r) => [r, rng.int(cm.reels.n)]);
};

const replay = (s: Sitting, log: string) => {
  const out: string[] = [];
  for (let g = 0; g + 6 <= log.length; g += 6)
    out.push(s.game(() => [0, 2, 4].map((k) => [parseInt(log[g + k], 36), parseInt(log[g + k + 1], 36)] as [number, number])));
  return out;
};

describe('machine #2 session restore from the press log', () => {
  test('a replayed log gives the same games, presentation, statistics and random streams', () => {
    for (const [setting, seed] of [[0, 31], [2, 4000000001], [5, 77]]) {
      const live = new Sitting(setting, seed);
      const play = player(new Rng(seed ^ 5));
      const games = Array.from({ length: 12000 }, () => live.game(play));
      const back = new Sitting(setting, seed);
      expect(replay(back, live.log)).toEqual(games);
      expect(back.state()).toBe(live.state());
    }
  }, 60_000);

  test('a session closed in any state (前兆, fake 前兆, CZ, AT, 継続ジャッジ, after an end screen) continues unchanged', () => {
    const want: Record<string, (s: Sitting) => boolean> = {
      pre: (s) => s.at.state === 'pre' && s.dir.realPre,
      fake: (s) => s.dir.stage.kind === 'pre' && !s.dir.realPre,
      cz: (s) => s.at.state === 'cz',
      at: (s) => s.at.state === 'at' && s.at.setLeft > 10,
      judge: (s) => s.dir.stage.kind === 'at' && s.dir.stage.judge === 3,
      ended: (s) => s.screens.length === 2,
    };
    const seed = 123;
    for (const [name, is] of Object.entries(want)) {
      const live = new Sitting(3, seed);
      const play = player(new Rng(9));
      let g = 0;
      while (!is(live) && g++ < 30000) live.game(play);
      expect(is(live), name).toBe(true);
      const back = new Sitting(3, seed);
      replay(back, live.log);
      expect(back.state(), name).toBe(live.state());
      const a = player(new Rng(10));
      const b = player(new Rng(10));
      for (let i = 0; i < 500; i++) expect(back.game(b), `${name} +${i}`).toBe(live.game(a));
    }
  }, 60_000);
});

describe('machine #2 setting estimate over long play', () => {
  test('the tally stays consistent with what happened, net-limit ends included', () => {
    // the real 2,400 limit ends about 0.2% of ATs, so a low limit is used to reach that path often
    const spec = makeM2Form(M2);
    const low = new CompiledMachine({ ...spec, at: { ...spec.at!, zone: { ...spec.at!.zone, netLimit: 500 } } });
    let limits = 0;
    for (const seed of [1, 2, 3, 4]) {
      const s = new Sitting(5, seed, low);
      const play = player(new Rng(seed));
      let ends = 0;
      let conts = 0;
      for (let i = 0; i < 40000; i++) {
        const ev = JSON.parse(s.game(play))[3] as { type: string; reason?: string; set?: number }[];
        const limit = ev.some((e) => e.type === 'zoneEnd' && e.reason === 'limit');
        if (limit) limits++;
        else if (ev.some((e) => e.type === 'atEnd')) ends++;
        if (ev.some((e) => e.type === 'setStart' && e.set! > 1)) conts++;
      }
      expect(s.tally.sets).toEqual({ cont: conts, end: ends });
      for (const [tag, t] of Object.entries(s.tally.trials)) {
        expect(t.cz + t.at, tag).toBeLessThanOrEqual(t.n);
        expect(t.n, tag).toBeLessThanOrEqual(s.tally.roles[tag]);
      }
    }
    expect(limits).toBeGreaterThan(20);
  }, 60_000);

  test('a CZ or AT win changes nothing before it is announced', () => {
    const s = new Sitting(5, 21);
    const blind = emptyTally();
    const play = player(new Rng(3));
    let hidden = 0;
    for (let i = 0; i < 20000; i++) {
      s.game(play);
      const g = s.last;
      if (g.events.some((e) => e.type === 'preStart')) hidden++;
      // the same game without what only the engine knows
      const events = g.events.filter((e) => e.type !== 'preStart').map((e) => (e.type === 'czStart' ? { type: e.type } : e));
      tallyGame(blind, cm.spec.at!, M2_SHOW, { ...g, before: g.before === 'pre' ? 'normal' : g.before, events });
      if (g.events.length) expect(s.tally).toEqual(blind);
    }
    expect(hidden).toBeGreaterThan(20);
    expect(s.tally).toEqual(blind);
  }, 60_000);

  test('posteriors are calibrated: a probability of p comes true about p of the time', () => {
    const flat = Array(6).fill(1 / 6);
    const bins = Array.from({ length: 5 }, () => ({ p: 0, hit: 0, n: 0 }));
    let trueP = 0;
    const N = 40;
    for (let s = 0; s < 6; s++)
      for (let k = 0; k < N; k++) {
        const sit = new Sitting(s, 5000 + s * 1000 + k);
        const play = player(new Rng(k));
        for (let i = 0; i < 3000; i++) sit.game(play);
        const post = estimateAt(cm.spec, M2_SHOW, sit.tally, flat).total;
        expect(post.reduce((a, b) => a + b, 0)).toBeCloseTo(1, 9);
        trueP += post[s] / (6 * N);
        post.forEach((p, x) => {
          const b = bins[Math.min(4, Math.floor(p * 5))];
          b.p += p;
          b.n++;
          if (x === s) b.hit++;
        });
      }
    expect(trueP).toBeGreaterThan(0.18); // a blind guess is 0.167 (3,000G is short: docs/specs/machines.md)
    for (const b of bins) if (b.n >= 30) expect(Math.abs(b.hit - b.p) / Math.sqrt(b.n * 0.25), JSON.stringify(b)).toBeLessThan(3);
  }, 120_000);
});
