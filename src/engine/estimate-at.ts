import type { ShowSpec } from './show.ts';
import type { MachineSpec } from './types.ts';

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
  for (const [tag, r] of Object.entries(t.trials)) {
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

/**
 * Add one finished game. `stateBefore` = the AT state when the game started, `tag` = its lottery
 * tag, `events` = what the AT layer returned, `screen` = the end screen the Director picked.
 */
export function tallyGame(
  t: AtTally,
  stateBefore: string,
  mode: string,
  tag: string | undefined,
  events: { type: string; reason?: string; target?: string }[],
  screen: string | null,
): void {
  if (mode === 'normal') {
    t.games++;
    if (tag) t.roles[tag] = (t.roles[tag] ?? 0) + 1;
    if (stateBefore === 'normal' && tag) {
      const r = (t.trials[tag] ??= { n: 0, cz: 0, at: 0 });
      r.n++;
      // a win is the CZ/AT start, or the 前兆 that leads to it (the ceiling is not a role win)
      for (const e of events) {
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
