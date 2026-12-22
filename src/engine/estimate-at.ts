import type { ShowSpec, Stage } from './show.ts';
import type { AtEvent } from './at.ts';
import type { AtSpec, MachineSpec } from './types.ts';

/** What a player of an AT machine can count. Tags are told apart by the LCD's role effects. */
export interface AtTally {
  /** lottery games outside bonuses (any AT state) */
  games: number;
  /** role count per lottery tag over those games */
  roles: Record<string, number>;
  /**
   * while the screen showed plain normal play (no 前兆): per tag, how often it came, and how often the 前兆 that began
   * with that very game (or the game itself) ended in a CZ / a direct AT. A win counts once it is announced.
   */
  trials: Record<string, { n: number; cz: number; at: number }>;
  /** the role whose game began the 前兆 now on screen */
  opener?: string;
  /** set ends inside AT: continued / ended (zone-limit ends are left out) */
  sets: { cont: number; end: number };
  /** end screens seen, by id */
  screens: Record<string, number>;
  /** what the player cannot see between two hits, followed from what they saw; made by the first game */
  hidden?: Hidden;
}

/**
 * A forward filter over the hidden states of normal play. Per setting: the log likelihood of what was announced so far
 * (given the roles that came), and the chance of each hidden state: `high[g]` = nothing won, g 高確 games left; `cz`,
 * `direct`, `ceiling` = won, announced in k games (`cz` also keeps the 高確 games, which stand still until the CZ is over:
 * index k * high.length + g).
 */
interface Hidden {
  logs: number[];
  high: Float64Array[];
  pre: { cz: Float64Array; direct: Float64Array; ceiling: Float64Array }[];
  /** 規定ゲーム数 still possible, as [games, weight] per setting, and the games counted toward it */
  due: [number, number][][];
  count: number;
  /** games counted toward the ceiling, and where it is (an AT that ended in its first set brings it nearer) */
  since: number;
  ceiling: number;
  /** games since the 前兆 on screen began, -1 = none */
  age: number;
  /** `pre` may hold something; most games it is empty and is left alone */
  open: boolean;
}

/** One finished game as the player saw it. */
export interface AtGame {
  /** the AT state when the game started; 'pre' is read as 'normal', since only the machine knows it */
  before: string;
  /** mode the game was played in */
  mode: string;
  tag: string | undefined;
  /** the stop order used (index into ORDERS) */
  order: number;
  /** what AtController.after() returned; `preStart` and `count` are not used, since the screen does not tell them */
  events: AtEvent[];
  /** the stage on screen before and after this game; a 前兆 looks the same whether it is real or fake */
  stage: [Stage['kind'], Stage['kind']];
  /** the end screen the Director picked */
  screen: string | null;
}

export const emptyTally = (): AtTally => ({ games: 0, roles: {}, trials: {}, sets: { cont: 0, end: 0 }, screens: {} });

export interface AtEstimate {
  /** posterior per setting with the given prior */
  total: number[];
  /** each source alone, with a flat prior */
  parts: { id: string; name: string; post: number[] }[];
}

const normalize = (logs: number[]) => {
  const m = Math.max(...logs);
  if (!Number.isFinite(m)) return logs.map(() => 1 / logs.length);
  const w = logs.map((l) => Math.exp(l - m));
  const z = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / z);
};
const xlog = (k: number, p: number) => (k === 0 ? 0 : k * Math.log(p));

export function estimateAt(spec: MachineSpec, show: ShowSpec, t: AtTally, prior: number[]): AtEstimate {
  const at = spec.at!;
  const S = spec.settings;
  const roleLog = Array<number>(S).fill(0);
  const czLog = Array<number>(S).fill(0);
  const contLog = Array<number>(S).fill(0);
  const scrLog = Array<number>(S).fill(0);
  // roles: Poisson per tag (only tags whose weights differ by setting carry information)
  const byTag = new Map<string, number[]>();
  for (const e of spec.lottery) if (e.tag) byTag.set(e.tag, (byTag.get(e.tag) ?? Array(S).fill(0)).map((x, s) => x + e.weights[s]));
  for (const [tag, ws] of byTag) {
    const k = t.roles[tag] ?? 0;
    for (let s = 0; s < S; s++) {
      const p = ws[s] / 65536;
      roleLog[s] += xlog(k, p) - t.games * p;
    }
  }
  t.hidden?.logs.forEach((l, s) => (czLog[s] = l));
  for (let s = 0; s < S; s++) {
    const pc = at.at.continue[s] / 65536;
    contLog[s] += xlog(t.sets.cont, pc) + xlog(t.sets.end, 1 - pc);
  }
  for (const sc of show.endScreens) {
    const k = t.screens[sc.id] ?? 0;
    if (!k) continue;
    for (let s = 0; s < S; s++) {
      const tot = show.endScreens.reduce((a, x) => a + x.w[s], 0);
      scrLog[s] += sc.w[s] === 0 ? -Infinity : xlog(k, sc.w[s] / tot);
    }
  }
  const total = normalize(roleLog.map((_, s) => Math.log(prior[s]) + roleLog[s] + czLog[s] + contLog[s] + scrLog[s]));
  return {
    total,
    parts: [
      { id: 'roles', name: '小役の出現率', post: normalize(roleLog) },
      { id: 'cz', name: '通常時のCZ・AT当選率', post: normalize(czLog) },
      { id: 'cont', name: 'ATのセット継続率', post: normalize(contLog) },
      { id: 'screens', name: 'AT終了画面', post: normalize(scrLog) },
    ],
  };
}

const sum = (w: Float64Array) => w.reduce((a, x) => a + x, 0);
const longest = (table: [number, number][] | undefined) => Math.max(0, ...(table ?? []).map(([g]) => g));
/** a [value, weight] table with its weights as shares of 1 */
const share = (table: [number, number][]) => {
  const total = table.reduce((a, [, w]) => a + w, 0);
  return table.map(([g, w]): [number, number] => [g, w / total]);
};

function startHidden(at: AtSpec): Hidden {
  const S = at.at.continue.length;
  const N = longest(at.high?.games) + 1;
  const each = <T>(make: (s: number) => T) => Array.from({ length: S }, (_, s) => make(s));
  const h: Hidden = {
    logs: Array(S).fill(0),
    high: each(() => new Float64Array(N)),
    pre: each(() => ({
      cz: new Float64Array((longest(at.pre?.cz) + 1) * N),
      direct: new Float64Array(longest(at.pre?.direct) + 1),
      ceiling: new Float64Array(longest(at.pre?.ceiling) + 1),
    })),
    due: each(() => share(at.counts?.table ?? [])),
    count: 0,
    since: 0,
    ceiling: at.ceiling,
    age: -1,
    open: false,
  };
  for (let s = 0; s < S; s++) nothingWon(h, s);
  return h;
}

/** nothing is won and 高確 is off */
function nothingWon(h: Hidden, s: number): void {
  h.high[s].fill(0)[0] = 1;
  noPre(h, s);
}
function noPre(h: Hidden, s: number): void {
  for (const x of Object.values(h.pre[s])) x.fill(0);
}

/** 高確: one game passes; the role may start or renew it (the longer of what is left and what is drawn) */
function tickHigh(b: Float64Array, high: AtSpec['high'], tag: string | undefined, s: number): void {
  if (!high) return;
  b[0] += b[1];
  b.copyWithin(1, 2);
  b[b.length - 1] = 0;
  const up = tag ? (high.up[tag]?.[s] ?? 0) / 65536 : 0;
  if (up === 0) return;
  const old = Float64Array.from(b);
  for (let g = 0; g < b.length; g++) b[g] *= 1 - up;
  for (const [len, w] of share(high.games)) for (let g = 0; g < b.length; g++) b[Math.max(g, len)] += old[g] * up * w;
}

/** the chance that a fake 前兆 that has run `age` games ends with this one (Director: its length, or 3 games early when quiet) */
function fakeEnds(show: ShowSpec, age: number): number {
  let now = 0;
  let rest = 0;
  for (const [len, w] of show.fakeLength) {
    const quiet = len >= 7 ? show.quietFake : 0;
    for (const [end, p] of [[len, w * (1 - quiet)], [len - 3, w * quiet]]) {
      if (end >= age) rest += p;
      if (end === age) now += p;
    }
  }
  return rest > 0 ? now / rest : 1;
}

/** One game of normal play, step by step as AtController.after() plays it. */
function step(h: Hidden, at: AtSpec, g: AtGame, off: boolean): void {
  const tag = off ? undefined : g.tag;
  const running = h.open;
  const drawn = tag !== undefined && (at.normal[tag] ?? at.high?.normal[tag]) !== undefined;
  if (!off) {
    h.count++;
    h.since++;
  }
  const told = g.events.find((e) => e.type === 'czStart' || e.type === 'atStart');
  const route = told && (told.type === 'czStart' ? 'cz' : told.reason === 'ceiling' ? 'ceiling' : 'direct');
  for (let s = 0; s < h.logs.length; s++) {
    const high = h.high[s];
    const pre = h.pre[s];
    const N = high.length;
    const passed = !off && at.counts !== undefined && h.due[s].some(([games]) => games <= h.count);
    if (!running && !drawn && !passed && !route && (off || h.since < h.ceiling)) {
      tickHigh(high, at.high, tag, s); // most games: nothing can be won or announced
      continue;
    }
    h.open = true;
    // what is announced with this game
    const nowCz = new Float64Array(N);
    const now = { direct: 0, ceiling: 0 };
    if (!off && running) {
      nowCz.set(pre.cz.subarray(N, 2 * N));
      pre.cz.copyWithin(N, 2 * N).fill(0, Math.max(N, pre.cz.length - N));
      for (const k of ['direct', 'ceiling'] as const) {
        now[k] = pre[k][1] ?? 0;
        pre[k].copyWithin(1, 2).fill(0, Math.max(1, pre[k].length - 1));
      }
    }
    // the lottery of this game: a direct AT, else a CZ, else the ceiling, else 規定ゲーム数
    const wonCz = new Float64Array(N);
    const won = { direct: 0, ceiling: 0 };
    if (drawn)
      for (let left = 0; left < N; left++) {
        const c = (left > 0 ? at.high!.normal : at.normal)[tag!];
        const x = high[left];
        const direct = x * ((c?.at?.[s] ?? 0) / 65536);
        won.direct += direct;
        wonCz[left] = (x - direct) * ((c?.cz?.[s] ?? 0) / 65536);
        high[left] = x - direct - wonCz[left];
      }
    tickHigh(high, at.high, tag, s);
    tickHigh(wonCz, at.high, tag, s);
    if (!off && h.since >= h.ceiling) {
      won.ceiling = sum(high);
      high.fill(0);
    }
    if (!off && at.counts) {
      const all = h.due[s].reduce((a, [, w]) => a + w, 0);
      h.due[s] = h.due[s].filter(([games]) => games > h.count);
      const p = all > 0 ? 1 - h.due[s].reduce((a, [, w]) => a + w, 0) / all : 1;
      if (p > 0)
        for (let left = 0; left < N; left++) {
          wonCz[left] += high[left] * p;
          high[left] *= 1 - p;
        }
    }
    for (const [k, w] of share(at.pre?.cz ?? [[0, 1]])) for (let left = 0; left < N; left++) k > 0 ? (pre.cz[k * N + left] += wonCz[left] * w) : (nowCz[left] += wonCz[left] * w);
    for (const r of ['direct', 'ceiling'] as const) for (const [k, w] of share(at.pre?.[r] ?? [[0, 1]])) k > 0 ? (pre[r][k] += won[r] * w) : (now[r] += won[r] * w);
    if (!route) continue;
    h.logs[s] += Math.log(route === 'cz' ? sum(nowCz) : now[route]);
    nothingWon(h, s);
    if (route === 'cz') high.set(nowCz); // `follow` makes it a share of 1
  }
}

/** Follow the hidden states through one game. */
function follow(h: Hidden, at: AtSpec, show: ShowSpec, g: AtGame, off: boolean): void {
  const S = h.logs.length;
  const has = (type: AtEvent['type']) => g.events.some((e) => e.type === type);
  const told = has('czStart') || has('atStart');
  if (has('zoneStart')) {
    h.count = h.since = 0;
    for (let s = 0; s < S; s++) {
      nothingWon(h, s);
      if (!at.high) continue;
      const p = at.high.start[s] / 65536;
      h.high[s][0] = 1 - p;
      for (const [left, w] of share(at.high.games)) h.high[s][left] += p * w;
    }
  }
  if (g.before === 'normal' && g.mode === 'normal') step(h, at, g, off);
  for (const e of g.events) {
    if (e.type === 'czEnd' && !e.success) {
      h.count = 0;
      for (let s = 0; s < S; s++) {
        h.due[s] = share(at.counts?.table ?? []);
        if (h.since < h.ceiling) continue;
        // the ceiling was reached before the CZ
        for (const [k, w] of share(at.pre?.ceiling ?? [])) h.pre[s].ceiling[k] += w;
        h.high[s].fill(0);
        h.open = true;
      }
    } else if (e.type === 'atEnd') {
      h.ceiling = at.ceilingShort !== undefined && e.sets === 1 ? at.ceilingShort : at.ceiling;
      for (let s = 0; s < S; s++) {
        const pull = at.counts?.pull;
        const p = pull ? pull.chance[s] / 65536 : 0;
        h.due[s] = [...share(at.counts?.table ?? []).map(([n, w]): [number, number] => [n, w * (1 - p)]), ...share(pull?.games ?? []).map(([n, w]): [number, number] => [n, w * p])];
      }
    } else if (e.type === 'zoneEnd') for (let s = 0; s < S; s++) nothingWon(h, s);
  }

  // what the screen showed: a real 前兆 is always on it; with nothing won, one there is a fake
  const [was, is] = g.stage;
  let fake = 1;
  if (was === 'pre') h.age++;
  if (is === 'normal' || is === 'pre') {
    let on: number;
    if (was === 'pre' && !told) on = 1 - fakeEnds(show, h.age);
    else on = g.mode === 'normal' ? Math.round((g.tag !== undefined && g.tag in show.fakePre ? show.fakePre[g.tag] : show.fakePre.any) * 65536) / 65536 : 0;
    fake = is === 'pre' ? on : 1 - on;
  }
  if (is !== 'pre') h.age = -1;
  else if (was !== 'pre') h.age = 0;
  for (let s = 0; s < S; s++) {
    const high = h.high[s];
    const pre = h.pre[s];
    if (is !== 'pre' && h.open) noPre(h, s);
    let z = 0;
    for (let left = 0; left < high.length; left++) z += high[left] *= fake;
    const real = is === 'pre' ? Object.values(pre) : [];
    for (const x of real) z += sum(x);
    if (!told) h.logs[s] += Math.log(z); // an announcement was weighed in `step`
    for (const x of [high, ...real]) for (let i = 0; i < x.length; i++) x[i] /= z;
  }
  if (is !== 'pre') h.open = false;
}

/** Add one finished game. It uses only what the player saw: a CZ or AT counts once it is announced. */
export function tallyGame(t: AtTally, at: AtSpec, show: ShowSpec, game: AtGame): void {
  const g = game.before === 'pre' ? { ...game, before: 'normal' } : game;
  const off = at.leftFirst === true && g.order >= 2 && g.before !== 'at'; // the game drew nothing (AtSpec.leftFirst)
  const [was, is] = g.stage;
  follow((t.hidden ??= startHidden(at)), at, show, g, off);
  if (g.mode === 'normal') {
    t.games++;
    if (g.tag) t.roles[g.tag] = (t.roles[g.tag] ?? 0) + 1;
    if (g.before === 'normal' && was !== 'pre') {
      t.opener = off ? undefined : g.tag;
      if (t.opener) (t.trials[t.opener] ??= { n: 0, cz: 0, at: 0 }).n++;
    }
  }
  for (const e of g.events) {
    if (e.type === 'czStart' && t.opener) t.trials[t.opener].cz++;
    else if (e.type === 'atStart' && e.reason === 'direct' && t.opener) t.trials[t.opener].at++;
    else if (e.type === 'setStart' && g.before === 'at') t.sets.cont++;
    else if (e.type === 'atEnd') t.sets.end++;
    else if (e.type === 'zoneEnd' && e.reason === 'limit' && g.before === 'at') t.sets.end--;
  }
  if (is !== 'pre') t.opener = undefined;
  if (g.screen) t.screens[g.screen] = (t.screens[g.screen] ?? 0) + 1;
}
