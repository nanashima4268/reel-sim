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
  /**
   * The control steers away from showing this role even when it is won (e.g. a zero-payout bonus
   * that should stay held). The simulation test (max player) still lines it up.
   */
  avoid?: boolean;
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
  /** label used by the AT layer to look up its tables (e.g. "bell", "cherry") */
  tag?: string;
  /** replay-only entries: weights per RT state (states not listed use `weights`) */
  rtWeights?: Record<string, number[]>;
}

/**
 * RT: states with their own replay probability. Per 別表第5 (1) ハ (ニ) the replay probability may change
 * only when (a) a bonus is flagged, (b) bonus symbols are displayed, (c) a bonus ends, (d) specific
 * symbols are displayed while no bonus is flagged or active, (e) a set number of games after (c) or (d).
 */
export interface RtSpec {
  initial: string;
  states: {
    id: string;
    /** (e): after this many games in the state, move to `next` */
    games?: number;
    next?: string;
  }[];
  on: {
    event: 'flag' | 'display' | 'end' | 'role';
    /** event 'role': the role whose display triggers the move (d) */
    role?: string;
    /** only from these states (default: any) */
    from?: string[];
    to: string;
  }[];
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

/** A stopping shape: every [reel, row, symbol ids] cell matches (row 0 top, 1 middle, 2 bottom). */
export interface ShapeSpec {
  cells: [number, number, string[]][];
  /** > 0 preferred, < 0 avoided; below 1000 so that it only chooses between stops that win the same, and below 100 where a bonus can be held */
  score: number;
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
  /** optional: machines without a REG */
  rb?: BonusSpec;
  priority: Priority;
  /**
   * リーチ目: symbols on one active line (null = any) that stop without a win or replay only while a
   * bonus is won. The control avoids them in every other game.
   */
  reach?: (string | null)[][];
  /**
   * The control prefers stops without three alike on an inactive line (nothing is paid there, so it looks
   * like a win that does nothing). Wins are never given up for it.
   */
  avoidFakeLines?: boolean;
  /** per lottery tag: shapes the control steers toward or away from, never at the cost of a win */
  shapes?: Record<string, ShapeSpec[]>;
  rt?: RtSpec;
  at?: AtSpec;
  art?: ArtSpec;
}

/** Chance out of 65536, one per setting. */
export type PerSetting = number[];

/**
 * AT layer (industry self-regulation, not the 規則): runs on top of the lottery and never changes it.
 * Navigation, CZ/AT lotteries and the ceiling work only inside the advantage zone (有利区間).
 */
export interface AtSpec {
  zone: {
    /** the zone ends once net medals (out - in) reach this */
    netLimit: number;
    /** 'low': measured from the lowest point in the zone; 'start': from the zone start */
    measure: 'low' | 'start';
  };
  /** normal games in the zone without AT, then AT starts */
  ceiling: number;
  /** the ceiling after an AT that ended in its first set */
  ceilingShort?: number;
  /**
   * 規定ゲーム数: after a failed CZ or an AT, the count of normal games at which the next CZ is won is drawn
   * from `table` as [games, weight][]. `pull` = chance that an AT is followed by an early one (引き戻し).
   */
  counts?: { table: [number, number][]; pull?: { chance: PerSetting; games: [number, number][] } };
  /**
   * 前兆: games between winning CZ/AT and its start, as [games, weight][] per route. During them
   * no new CZ/AT is drawn. Omit for an immediate start.
   */
  pre?: { cz: [number, number][]; direct: [number, number][]; ceiling: [number, number][] };
  /** normal state: per entry tag, chance of entering CZ or AT directly */
  normal: Record<string, { cz?: PerSetting; at?: PerSetting }>;
  /**
   * 高確 (never shown outright): while it lasts `normal` here replaces the chances above. `up` = per tag,
   * chance of entering it; `start` = chance of being in it when a zone starts (a new machine, after an AT).
   */
  high?: { up: Record<string, PerSetting>; games: [number, number][]; start: PerSetting; normal: Record<string, { cz?: PerSetting; at?: PerSetting }> };
  /**
   * Without navigation the left reel must be stopped first: otherwise the game draws nothing for CZ/AT
   * and the ceiling and 前兆 do not advance (a penalty limited to that game, allowed from 6.1号機).
   */
  leftFirst?: boolean;
  cz: {
    games: number;
    /** navigate stop-order bells during CZ (default false) */
    nav?: boolean;
    /** per entry tag, chance that CZ succeeds (AT starts after CZ) */
    success: Record<string, PerSetting>;
  };
  at: {
    /** games per set */
    setGames: number;
    /** games without navigation before each following set (a losing stretch), default 0 */
    gapGames?: number;
    /** chance the next set follows when a set ends */
    continue: PerSetting;
    /** per entry tag: chance of adding games and the size table [games, weight][] */
    add: Record<string, { chance: PerSetting; table: [number, number][] }>;
  };
}

/**
 * ART layer of a 5号機-style machine: real bonuses plus a navigated high-replay RT. There is no
 * advantage zone. It runs on top of the lottery and never changes it; the RT itself moves only by
 * what the reels show (RtSpec).
 */
export interface ArtSpec {
  /** RT state in which ART games are counted */
  highRt: string;
  /**
   * RT state left only by a missed bell (こぼし目): no navigation is shown in it, because a navigated player
   * would never miss and never leave it.
   */
  waitRt?: string;
  /** games per set */
  setGames: number;
  /** chance the next set follows when a set ends */
  continue: PerSetting;
  /** outside ART: per entry tag, chance of winning ART */
  normal: Record<string, PerSetting>;
  /**
   * 高確 (hidden): `up` = per tag, chance of moving up from 低確 and how long it lasts as
   * [games, weight][]; `normal` replaces the ART chances while it lasts. A bonus outside ART also
   * moves up with chance `afterBonus`.
   */
  high?: { up: Record<string, PerSetting>; games: [number, number][]; normal: Record<string, PerSetting>; afterBonus: PerSetting };
  /** 前兆 after a win by a role or the ceiling, as [games, weight][]. Omit to start at once. */
  pre?: [number, number][];
  /** chance of winning ART during a bonus that came outside ART, decided when it ends */
  bonus: { BB: PerSetting; RB: PerSetting };
  /** games added by a bonus that comes during ART */
  bonusAdd: { BB: number; RB: number };
  /** during ART: per entry tag, chance of adding games and the size table [games, weight][] */
  add: Record<string, { chance: PerSetting; table: [number, number][] }>;
  /** normal games without a bonus or ART, then ART is won */
  ceiling: number;
}

export const FIVE_LINES: number[][] = [
  [1, 1, 1],
  [0, 0, 0],
  [2, 2, 2],
  [0, 1, 2],
  [2, 1, 0],
];
