import type { ShowSpec } from './show.ts';
import type { AtSpec, MachineSpec } from './types.ts';

/** What a player of an AT machine can count. Tags are told apart by the LCD's role effects. */
export interface AtTally {
  /** lottery games outside bonuses (any AT state) */
  games: number;
  /** role count per lottery tag over those games */
  roles: Record<string, number>;
  /** in the plain normal state (not 前兆/CZ/AT): per tag, how often it came and what it won */
  trials: Record<string, { n: number; cz: number; at: number }>;
  /** set ends inside AT: continued / ended (zone-limit ends are left out) */
  sets: { cont: number; end: number };
  /** end screens seen, by id */
  screens: Record<string, number>;
  /**
   * machines with a hidden 高確: per setting, the log likelihood of every normal-state result so far and the
   * chance of each number of 高確 games left, given what the player saw (a forward filter)
   */
  high?: { logs: number[]; belief: Float64Array[] };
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
  // CZ / direct AT per tag in the normal state: categorical (AT is drawn before CZ)
  if (at.high) t.high?.logs.forEach((l, s) => (czLog[s] += l));
  else for (const [tag, r] of Object.entries(t.trials)) {
    const c = at.normal[tag];
    if (!c) continue;
    for (let s = 0; s < S; s++) {
      const pa = (c.at?.[s] ?? 0) / 65536;
      const pc = (1 - pa) * ((c.cz?.[s] ?? 0) / 65536);
      czLog[s] += xlog(r.at, pa) + xlog(r.cz, pc) + xlog(r.n - r.at - r.cz, 1 - pa - pc);
    }
  }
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

/** One game of the 高確 filter, step by step as AtController.after() plays it. */
function followHigh(t: AtTally, at: AtSpec, h: NonNullable<AtSpec['high']>, stateBefore: string, mode: string, tag: string | undefined, events: { type: string; reason?: string; target?: string; count?: boolean }[]): void {
  const S = at.at.continue.length;
  const N = Math.max(...h.games.map(([g]) => g)) + 1;
  const total = h.games.reduce((a, [, w]) => a + w, 0);
  const fresh = () =>
    Array.from({ length: S }, (_, s) => {
      const b = new Float64Array(N);
      const p = h.start[s] / 65536;
      b[0] = 1 - p;
      for (const [g, w] of h.games) b[g] += (p * w) / total;
      return b;
    });
  t.high ??= { logs: Array(S).fill(0), belief: fresh() };
  if (events.some((e) => e.type === 'zoneStart')) t.high.belief = fresh();
  if (stateBefore !== 'normal' || mode !== 'normal') return;
  const won = (route: string, start: string) => events.some((e) => !e.count && ((e.type === 'preStart' && e.target === route) || (e.type === start && (start === 'czStart' || e.reason === route))));
  const result = won('direct', 'atStart') ? 'at' : won('cz', 'czStart') ? 'cz' : 'none';
  for (let s = 0; s < S; s++) {
    const b = t.high.belief[s];
    if (tag && (at.normal[tag] || h.normal[tag])) {
      const like = (c: { cz?: number[]; at?: number[] } | undefined) => {
        const pa = (c?.at?.[s] ?? 0) / 65536;
        const pc = (1 - pa) * ((c?.cz?.[s] ?? 0) / 65536);
        return result === 'at' ? pa : result === 'cz' ? pc : 1 - pa - pc;
      };
      const [low, high] = [like(at.normal[tag]), like(h.normal[tag])];
      let z = 0;
      for (let g = 0; g < N; g++) z += b[g] *= g > 0 ? high : low;
      t.high.logs[s] += Math.log(z);
      if (z > 0) for (let g = 0; g < N; g++) b[g] /= z;
    }
    // one game passes; the role may start or renew 高確 (the longer of what is left and what is drawn)
    b[0] += b[1];
    b.copyWithin(1, 2);
    b[N - 1] = 0;
    const up = tag ? (h.up[tag]?.[s] ?? 0) / 65536 : 0;
    if (up > 0) {
      const old = Float64Array.from(b);
      for (let g = 0; g < N; g++) b[g] *= 1 - up;
      for (const [len, w] of h.games) for (let g = 0; g < N; g++) b[Math.max(g, len)] += (old[g] * up * w) / total;
    }
  }
}

/**
 * Add one finished game. `stateBefore` = the AT state when the game started, `tag` = its lottery
 * tag, `events` = what the AT layer returned, `screen` = the end screen the Director picked,
 * `how` = the AT numbers and the stop order used (needed by machines with 高確 or the left-first rule).
 */
export function tallyGame(
  t: AtTally,
  stateBefore: string,
  mode: string,
  tag: string | undefined,
  events: { type: string; reason?: string; target?: string; count?: boolean }[],
  screen: string | null,
  how?: { at: AtSpec; order: number },
): void {
  const off = how?.at.leftFirst === true && how.order >= 2; // the game drew nothing (AtSpec.leftFirst)
  if (how?.at.high) followHigh(t, how.at, how.at.high, stateBefore, mode, off ? undefined : tag, events);
  if (mode === 'normal') {
    t.games++;
    if (tag) t.roles[tag] = (t.roles[tag] ?? 0) + 1;
    if (stateBefore === 'normal' && tag && !off) {
      const r = (t.trials[tag] ??= { n: 0, cz: 0, at: 0 });
      r.n++;
      // a win is the CZ/AT start, or the 前兆 that leads to it (the ceiling and 規定ゲーム数 are not role wins)
      for (const e of events) {
        if (e.count) continue;
        if ((e.type === 'preStart' && e.target === 'cz') || e.type === 'czStart') r.cz++;
        else if ((e.type === 'preStart' && e.target === 'direct') || (e.type === 'atStart' && e.reason === 'direct')) r.at++;
      }
    }
  }
  for (const e of events) {
    if (e.type === 'setStart' && stateBefore === 'at') t.sets.cont++;
    else if (e.type === 'atEnd') t.sets.end++;
    else if (e.type === 'zoneEnd' && e.reason === 'limit' && stateBefore === 'at') t.sets.end--;
  }
  if (screen) t.screens[screen] = (t.screens[screen] ?? 0) + 1;
}
