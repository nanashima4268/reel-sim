import type { MachineSpec } from './types.ts';

/**
 * Setting estimation (Bayes). Each event is modelled as a Poisson count over normal games:
 *   log L(s) = sum_i ( k_i * log p_i(s) - n * p_i(s) )
 *   posterior(s) ∝ prior(s) * L(s)
 */
export interface EventDef {
  id: string;
  name: string;
  /** an entry of the normal lottery counts toward this event when this returns true */
  match: (roles: string[]) => boolean;
}

/** Events a player can see (assumes cherry is aimed). */
export const VISIBLE_EVENTS: EventDef[] = [
  { id: 'BB', name: 'BIG', match: (r) => r.includes('BB') },
  { id: 'RB', name: 'REG', match: (r) => r.includes('RB') },
  { id: 'PL', name: 'プラム', match: (r) => r.length === 1 && r[0] === 'PL' },
  { id: 'CHRB', name: 'チェリー重複REG', match: (r) => r.includes('CH') && r.includes('RB') },
];

/** Every lottery outcome, as only the machine knows it. */
export const INTERNAL_EVENTS: EventDef[] = [
  { id: 'BB1', name: '単独BIG', match: (r) => r.length === 1 && r[0] === 'BB' },
  { id: 'CHBB', name: 'チェリー重複BIG', match: (r) => r.includes('CH') && r.includes('BB') },
  { id: 'RB1', name: '単独REG', match: (r) => r.length === 1 && r[0] === 'RB' },
  { id: 'CHRB', name: 'チェリー重複REG', match: (r) => r.includes('CH') && r.includes('RB') },
  { id: 'PL', name: 'プラム', match: (r) => r.length === 1 && r[0] === 'PL' },
  { id: 'SUBB', name: 'スイカ重複BIG', match: (r) => r.includes('SU') && r.includes('BB') },
  { id: 'SURB', name: 'スイカ重複REG', match: (r) => r.includes('SU') && r.includes('RB') },
  { id: 'CH1', name: '単独チェリー', match: (r) => r.length === 1 && r[0] === 'CH' },
];

/** p[setting][event] per normal game */
export function eventProbs(spec: MachineSpec, events: EventDef[]): number[][] {
  return Array.from({ length: spec.settings }, (_, s) =>
    events.map((ev) => spec.lottery.filter((e) => ev.match(e.roles)).reduce((a, e) => a + e.weights[s], 0) / 65536),
  );
}

export function posterior(p: number[][], counts: number[], games: number, prior: number[]): number[] {
  const logs = p.map((ps, s) => Math.log(prior[s]) + ps.reduce((a, q, i) => a + counts[i] * Math.log(q) - games * q, 0));
  const m = Math.max(...logs);
  const w = logs.map((l) => Math.exp(l - m));
  const z = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / z);
}
