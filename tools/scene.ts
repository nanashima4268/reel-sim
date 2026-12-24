/**
 * Plays a machine in Node, with the streams the page uses, up to the game before the first one that `want`
 * accepts, and returns the page's save for that point. For tools that show a rare scene (shot.ts --at).
 */
import { ArtController } from '../src/engine/art.ts';
import { AtController } from '../src/engine/at.ts';
import { ORDERS } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { FoxDirector, type FoxLever, type FoxOutcome, type FoxStage } from '../src/engine/show-m3.ts';
import { Director, type LeverShow, type Outcome, type Stage } from '../src/engine/show.ts';
import { MACHINES, versionOf } from '../src/machines/registry.ts';

/** one game as `want` sees it */
export interface SceneGame {
  games: number;
  tag: string | undefined;
  mode: string;
  /** a bonus drawn at this lever (machines #1 and #3) */
  newBonus: boolean;
  /** what the screen shows before the lever, and after the game */
  before: Stage | FoxStage | null;
  next: Stage | FoxStage | null;
  lever: LeverShow | FoxLever | null;
  outcomes: (Outcome | FoxOutcome)[];
}

export interface Save {
  v: 2;
  seed: number;
  set: number;
  hall: string;
  log: string;
  ver: string;
}

/** `lead` games before the one found, so that what leads up to it can be shown too. */
export function saveBefore(machine: string, seed: number, set: number, want: (g: SceneGame) => boolean, lead = 0): { save: Save; games: number } {
  const entry = MACHINES[machine];
  const cm = new CompiledMachine(entry.spec());
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const setting = set - 1;
  const m = new Machine(cm, setting, new Rng(seed));
  const layer = () => new Rng((seed ^ 0x2468ace0) >>> 0);
  const at = cm.spec.at ? new AtController(cm, setting, layer()) : null;
  const art = cm.spec.art ? new ArtController(cm, setting, layer()) : null;
  const dir = at && entry.show ? new Director(entry.show, setting, (seed ^ 0x0f0f0f0f) >>> 0) : null;
  const fox = art && entry.foxShow ? new FoxDirector(entry.foxShow, (seed ^ 0x0f0f0f0f) >>> 0) : null;
  const hand = new Rng(99);
  const logs: string[] = [];
  for (let games = 0; games < 300_000; games++) {
    const before = dir?.stage ?? fox?.stage ?? null;
    const b = m.begin();
    const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
    const newBonus = b.newBonus !== 0;
    const lever = dir && at ? dir.lever(at, tag, b.mode, at.peek(b.entry, b.mode)) : fox && art ? fox.lever(art, tag, b.mode, art.peek(b.entry, b.mode), newBonus) : null;
    const nav = at?.nav(b.entry, b.mode) ?? art?.nav(b.entry, b.mode);
    const told = m.held && (!fox || fox.stage.kind === 'held') ? 31 - Math.clz32(m.held) : -1;
    let log = '';
    for (const r of nav ? ORDERS[nav[0]] : ORDERS[0]) {
      const spots: number[] = [];
      if (told >= 0 && !newBonus) cm.reels.sym[r].forEach((s, i) => s === cm.reels.pattern[told][r] && spots.push(i));
      let i = spots.length ? spots[hand.int(spots.length)] : hand.int(cm.reels.n);
      // on machine #1 the reel slips past a seven pressed right on it, to keep a cherry out: a few symbols early works as well
      if (spots.length && !fox) i = (i + hand.int(5)) % cm.reels.n;
      m.stopReel(r, i);
      log += r.toString(36) + i.toString(36);
    }
    const res = m.finish();
    let outcomes: SceneGame['outcomes'] = [];
    if (dir && at) outcomes = dir.after(at, tag, at.after(res), res.mode).outcomes;
    else if (fox && art) {
      const events = art.after(res, m);
      outcomes = fox.after(art, tag, events, { mode: res.mode, next: m.mode, newBonus });
    }
    if (want({ games, tag, mode: b.mode, newBonus, before, next: dir?.stage ?? fox?.stage ?? null, lever, outcomes })) {
      const kept = Math.max(0, logs.length - lead);
      return { save: { v: 2, seed, set, hall: 'even', log: logs.slice(0, kept).join(''), ver: versionOf(machine) }, games: kept };
    }
    logs.push(log);
  }
  throw Error(`${machine}: no such game with seed ${seed}`);
}
