import type { ArtEvent } from './art.ts';
import type { AtEstimate } from './estimate-at.ts';
import type { FoxShowSpec, FoxStage } from './show-m3.ts';
import type { ArtSpec, MachineSpec } from './types.ts';

/** What a player of a bonus + ART machine can count (roles are told apart by the effects). */
export interface ArtTally {
  games: number;
  bb: number;
  rb: number;
  roles: Record<string, number>;
  /** bonuses that came outside an announced ART: how many, and how many ended with ART announced */
  bonus: { BB: [number, number]; RB: [number, number] };
  sets: { cont: number; end: number };
  /** the hidden 高確 and 前兆, followed from what the player saw */
  hidden: Hidden;
}

/**
 * A forward filter over what the player cannot see between two ARTs. Per setting: the log likelihood of the announcements so
 * far (given the roles that came), and the chance of each hidden state: `high[g]` = no ART won, g 高確 games left (0 = 低確);
 * `pre[k]` = ART won, announced in k games.
 */
export interface Hidden {
  logs: number[];
  high: Float64Array[];
  pre: Float64Array[];
  /** normal games since the last bonus or ART, for the ceiling (counted by the player as well) */
  since: number;
}

/** What the screen showed after the game (FoxDirector): it tells 高確 and a running 前兆 apart only in chances. */
export interface ArtSigns {
  show: FoxShowSpec;
  /** the stage on screen before and after this game; a 前兆 looks the same whether it is real or fake */
  before: FoxStage['kind'];
  after: FoxStage['kind'];
  /** fox fires lit by this game (0 = none) */
  fires: number;
  /** the scene picked by this game, -1 = not picked */
  scene: number;
}

export interface ArtGame {
  /** the ART state when the game started: only announced ART (prep, art) is told apart from normal play */
  before: string;
  /** mode the game was played in */
  mode: string;
  tag: string | undefined;
  events: ArtEvent[];
  /** a bonus was lined up / a bonus ended with this game */
  started: 'BB' | 'RB' | null;
  ended: boolean;
  signs?: ArtSigns;
}

const longest = (table: [number, number][] | undefined) => Math.max(0, ...(table ?? []).map(([g]) => g));

export function emptyArtTally(spec: MachineSpec): ArtTally {
  const n = spec.settings;
  const hidden: Hidden = {
    logs: Array(n).fill(0),
    high: Array.from({ length: n }, () => new Float64Array(longest(spec.art?.high?.games) + 1)),
    pre: Array.from({ length: n }, () => new Float64Array(longest(spec.art?.pre) + 1)),
    since: 0,
  };
  startLow(hidden);
  return { games: 0, bb: 0, rb: 0, roles: {}, bonus: { BB: [0, 0], RB: [0, 0] }, sets: { cont: 0, end: 0 }, hidden };
}

/** a new machine and the end of an ART: 低確, nothing won */
function startLow(h: Hidden): void {
  for (const b of h.high) (b.fill(0), (b[0] = 1));
  for (const b of h.pre) b.fill(0);
  h.since = 0;
}

/** a [value, weight] table with its weights as shares of 1 */
const share = (table: [number, number][]) => {
  const total = table.reduce((a, [, w]) => a + w, 0);
  return table.map(([g, w]) => [g, w / total]);
};
/** add `mass` spread over a [value, weight] table */
function spread(to: Float64Array, table: [number, number][], mass: number): void {
  for (const [g, w] of share(table)) to[g] += mass * w;
}

/** One game outside an announced ART, step by step as ArtController.after() plays it. */
function follow(h: Hidden, sp: ArtSpec, g: ArtGame): void {
  if (g.mode !== 'normal' && !g.ended) return; // nothing is drawn or told during a bonus
  const told = g.events.some((e) => e.type === 'artReveal');
  h.since = g.ended ? 0 : h.since + 1;
  const drawn = g.tag !== undefined;
  for (let s = 0; s < h.logs.length; s++) {
    const at = (c?: number[]) => (c?.[s] ?? 0) / 65536;
    const high = h.high[s];
    const pre = h.pre[s];
    const nextHigh = new Float64Array(high.length);
    const nextPre = new Float64Array(pre.length);
    let now = 0; // chance that it is announced with this game
    if (g.ended) {
      // a bonus's end announces a running 前兆 at once, or draws an ART, or 高確
      const p = at(sp.bonus[g.mode as 'BB' | 'RB']);
      const up = at(sp.high?.afterBonus);
      now = pre.reduce((a, x) => a + x, 0);
      for (let left = 0; left < high.length; left++) {
        now += high[left] * p;
        const lost = high[left] * (1 - p);
        nextHigh[left] += lost * (1 - up);
        if (up > 0) for (const [len, w] of share(sp.high!.games)) nextHigh[Math.max(left, len)] += lost * up * w;
      }
    } else {
      now = pre[1] ?? 0;
      for (let k = 2; k < pre.length; k++) nextPre[k - 1] = pre[k];
      let won = 0;
      for (let left = 0; left < high.length; left++) {
        if (!high[left]) continue;
        const p = drawn ? at((left > 0 ? sp.high!.normal : sp.normal)[g.tag!]) : 0;
        won += high[left] * p;
        const lost = high[left] * (1 - p);
        if (h.since >= sp.ceiling) won += lost;
        else if (left > 0) nextHigh[left - 1] += lost;
        else {
          const up = drawn ? at(sp.high?.up[g.tag!]) : 0;
          nextHigh[0] += lost * (1 - up);
          if (up > 0) spread(nextHigh, sp.high!.games, lost * up);
        }
      }
      if (sp.pre) spread(nextPre, sp.pre, won);
      else now += won;
    }
    if (told) {
      h.logs[s] += Math.log(now);
      continue;
    }
    if (g.signs) look(nextHigh, nextPre, g.signs, g.tag);
    const z = nextHigh.reduce((a, x) => a + x, 0) + nextPre.reduce((a, x) => a + x, 0);
    h.logs[s] += Math.log(z);
    h.high[s] = nextHigh.map((x) => x / z);
    h.pre[s] = nextPre.map((x) => x / z);
  }
  if (told) startLow(h);
}

/** weigh the hidden states by what the screen showed after the game */
function look(high: Float64Array, pre: Float64Array, s: ArtSigns, tag: string | undefined): void {
  const by = (low: number, up: number) => {
    high[0] *= low;
    for (let g = 1; g < high.length; g++) high[g] *= up;
  };
  if (s.after === 'normal') {
    pre.fill(0); // a running 前兆 is always on screen
    const { fires, highScene } = s.show;
    if (s.fires > 0) by(fires.low[s.fires - 1] / sum(fires.low), fires.high[s.fires - 1] / sum(fires.high));
    if (s.scene >= 0) by(highScene.low[s.scene] / sum(highScene.low), highScene.high[s.scene] / sum(highScene.high));
  } else if (s.before === 'normal' && s.after === 'pre') {
    // a 前兆 began: real, or (nothing won) a fake one
    const fake = s.show.fakePre[tag ?? 'any'] ?? s.show.fakePre.any;
    by(fake, fake);
  }
}
const sum = (w: number[]) => w.reduce((a, b) => a + b, 0);

/** Add one finished game. It uses only what the player saw: an ART win counts once it is announced. */
export function tallyArt(t: ArtTally, spec: MachineSpec, g: ArtGame): void {
  const announced = g.before === 'prep' || g.before === 'art';
  if (g.mode === 'normal') {
    t.games++;
    if (g.tag) t.roles[g.tag] = (t.roles[g.tag] ?? 0) + 1;
  }
  if (g.started) t[g.started === 'BB' ? 'bb' : 'rb']++;
  if (g.ended && !announced) {
    const b = t.bonus[g.mode as 'BB' | 'RB'];
    b[0]++;
    if (g.events.some((e) => e.type === 'artReveal')) b[1]++;
  }
  for (const e of g.events) {
    if (e.type === 'setStart') t.sets.cont++;
    else if (e.type === 'artEnd') t.sets.end++;
  }
  if (!announced) follow(t.hidden, spec.art!, g);
}

/** tags counted as rare roles; a machine without one simply never shows it */
const RARE = ['cherry', 'scherry', 'suika', 'ssuika', 'chance'];

export function estimateArt(spec: MachineSpec, t: ArtTally, prior: number[]): AtEstimate {
  const art = spec.art!;
  const all = Array.from({ length: spec.settings }, (_, s) => s);
  const xlog = (k: number, p: number) => (k === 0 ? 0 : k * Math.log(p));
  const rate = (s: number, match: (roles: string[], tag?: string) => boolean) => spec.lottery.reduce((a, e) => a + (match(e.roles, e.tag) ? e.weights[s] : 0), 0) / 65536;
  const poisson = (s: number, k: number, p: number) => xlog(k, p) - t.games * p;
  const bonus = all.map((s) => poisson(s, t.bb, rate(s, (r) => r.includes('BB'))) + poisson(s, t.rb, rate(s, (r) => r.includes('RB'))));
  const roles = all.map((s) => RARE.reduce((a, tag) => a + poisson(s, t.roles[tag] ?? 0, rate(s, (_, g) => g === tag)), 0));
  const wins = t.hidden.logs;
  const cont = all.map((s) => {
    const p = art.continue[s] / 65536;
    return xlog(t.sets.cont, p) + xlog(t.sets.end, 1 - p);
  });
  const norm = (logs: number[]) => {
    const m = Math.max(...logs);
    const w = logs.map((l) => Math.exp(l - m));
    const z = w.reduce((a, b) => a + b, 0);
    return w.map((x) => x / z);
  };
  return {
    total: norm(all.map((s) => Math.log(prior[s]) + bonus[s] + roles[s] + wins[s] + cont[s])),
    parts: [
      { id: 'bonus', name: 'ボーナスの出現率', post: norm(bonus) },
      { id: 'roles', name: '小役の出現率', post: norm(roles) },
      { id: 'wins', name: 'ARTの当選率（高確の見込みを含む）', post: norm(wins) },
      { id: 'cont', name: 'ARTの継続率', post: norm(cont) },
    ],
  };
}
