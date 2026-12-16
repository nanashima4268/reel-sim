import type { ArtEvent } from './art.ts';
import type { AtEstimate } from './estimate-at.ts';
import type { MachineSpec } from './types.ts';

/** What a player of a bonus + ART machine can count (roles are told apart by the effects). */
export interface ArtTally {
  games: number;
  bb: number;
  rb: number;
  roles: Record<string, number>;
  /** bonuses that came outside ART: how many, and how many brought ART */
  bonus: { BB: [number, number]; RB: [number, number] };
  sets: { cont: number; end: number };
}
export const emptyArtTally = (): ArtTally => ({ games: 0, bb: 0, rb: 0, roles: {}, bonus: { BB: [0, 0], RB: [0, 0] }, sets: { cont: 0, end: 0 } });

/** Add one finished game. `before` = the ART state when it started, `ended` = a bonus ended with it. */
export function tallyArt(t: ArtTally, before: string, mode: string, tag: string | undefined, events: ArtEvent[], started: 'BB' | 'RB' | null, ended: boolean): void {
  if (mode === 'normal') {
    t.games++;
    if (tag) t.roles[tag] = (t.roles[tag] ?? 0) + 1;
  }
  if (started) t[started === 'BB' ? 'bb' : 'rb']++;
  if (ended && before === 'normal' && mode !== 'normal') {
    const b = t.bonus[mode as 'BB' | 'RB'];
    b[0]++;
    if (events.some((e) => e.type === 'artWin')) b[1]++;
  }
  for (const e of events) {
    if (e.type === 'setStart') t.sets.cont++;
    else if (e.type === 'artEnd') t.sets.end++;
  }
}

/** tags counted as rare roles; a machine without one simply never shows it */
const RARE = ['cherry', 'scherry', 'suika', 'ssuika', 'chance'];

/** ART wins by small roles are left out: their chance depends on the hidden 高確. */
export function estimateArt(spec: MachineSpec, t: ArtTally, prior: number[]): AtEstimate {
  const art = spec.art!;
  const all = Array.from({ length: spec.settings }, (_, s) => s);
  const xlog = (k: number, p: number) => (k === 0 ? 0 : k * Math.log(p));
  const rate = (s: number, match: (roles: string[], tag?: string) => boolean) => spec.lottery.reduce((a, e) => a + (match(e.roles, e.tag) ? e.weights[s] : 0), 0) / 65536;
  const poisson = (s: number, k: number, p: number) => xlog(k, p) - t.games * p;
  const bonus = all.map((s) => poisson(s, t.bb, rate(s, (r) => r.includes('BB'))) + poisson(s, t.rb, rate(s, (r) => r.includes('RB'))));
  const roles = all.map((s) => RARE.reduce((a, tag) => a + poisson(s, t.roles[tag] ?? 0, rate(s, (_, g) => g === tag)), 0));
  const after = all.map((s) =>
    (['BB', 'RB'] as const).reduce((a, b) => {
      const p = art.bonus[b][s] / 65536;
      return a + xlog(t.bonus[b][1], p) + xlog(t.bonus[b][0] - t.bonus[b][1], 1 - p);
    }, 0),
  );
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
    total: norm(all.map((s) => Math.log(prior[s]) + bonus[s] + roles[s] + after[s] + cont[s])),
    parts: [
      { id: 'bonus', name: 'ボーナスの出現率', post: norm(bonus) },
      { id: 'roles', name: '小役の出現率', post: norm(roles) },
      { id: 'after', name: 'ボーナス後のART当選率', post: norm(after) },
      { id: 'cont', name: 'ARTの継続率', post: norm(cont) },
    ],
  };
}
