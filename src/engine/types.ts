/** Machine specification types (data only, no behaviour). */

export type RoleKind = 'small' | 'replay' | 'BB' | 'RB';

export interface RoleDef {
  id: string;
  name: string;
  kind: RoleKind;
  /** symbol id required on each reel, or null for "any" */
  pattern: (string | null)[];
  /** medals paid when completed (0 for replay and bonuses) */
  pay: number;
}

/**
 * Stop-order rule of a lottery entry (押し順役). Orders are written with L/C/R, `*` = any reel,
 * e.g. "LCR" (left, center, right) or "C**" (center first).
 */
export interface OrderRule {
  /** stop orders that count as correct */
  correct: string[];
  /** roles shown (and aimed at) when the order is correct */
  hit: string[];
  /** roles shown (and aimed at) when the order is wrong; empty = nothing */
  miss: string[];
}

/** One lottery entry. weights are out of 65536, one per setting (index 0 = setting 1). */
export interface LotteryEntry {
  /** the flag: every role won by this entry. Roles not named in `order` may show in any order. */
  roles: string[];
  weights: number[];
  order?: OrderRule;
}

export interface BonusSpec {
  /** medals bet per game during the bonus */
  bet: number;
  /** lottery used during the bonus */
  lottery: LotteryEntry[];
  /** BB: ends once total paid during the bonus exceeds this value */
  endWhenPaidOver?: number;
  /** RB: ends after this many wins */
  maxWins?: number;
  /** RB: ends after this many games */
  maxGames?: number;
}

export type Priority = 'bonus-first' | 'small-first';

export interface MachineSpec {
  id: string;
  name: string;
  /** regulation profile id, e.g. "6.5" */
  regulation: string;
  settings: number;
  bet: number;
  symbols: { id: string; name: string }[];
  /** reel strips, index 0..N-1. Center row shows strip[pos], top strip[pos-1], bottom strip[pos+1]. */
  reels: string[][];
  /** active pay lines as row index per reel (0 top, 1 middle, 2 bottom) */
  lines: number[][];
  roles: RoleDef[];
  /** normal-state lottery */
  lottery: LotteryEntry[];
  bb: BonusSpec;
  rb: BonusSpec;
  priority: Priority;
}

export const FIVE_LINES: number[][] = [
  [1, 1, 1],
  [0, 0, 0],
  [2, 2, 2],
  [0, 1, 2],
  [2, 1, 0],
];
