/**
 * Regulation profiles. Values marked `rule` come from 遊技機の認定及び型式の検定等に関する規則 別表第5
 * (e-Gov, checked 2026-12-14). Others are interpretation / industry self-regulation and are tunable.
 */
export interface PayoutTest {
  games: number;
  /** lower bound (exclusive) for the random-press test; null if none */
  lo: number | null;
  /** upper bound (exclusive) for both tests */
  hi: number;
}

export interface RegulationProfile {
  id: string;
  name: string;
  /** rule */
  maxBet: number;
  maxPayPerWin: number;
  maxSymbolsPerReel: number;
  maxSymbolKinds: number;
  maxSettings: number;
  /** replay probability lower bound */
  minReplayProb: number;
  tests: PayoutTest[];
  /** bonus payout share over `roleRatioGames`: all bonus / type-1 special roles */
  roleRatioGames: number;
  maxRoleRatio: number;
  maxType1RoleRatio: number;
  /** combination-count limits as fractions of all combinations */
  winComboMin: number;
  winComboMax: number;
  replayComboMin: number;
  bbComboMax: number;
  rbComboMax: number;
  /** BB ends once paid over this */
  bbMaxPaidOver: number;
}

export const REG_6: RegulationProfile = {
  id: '6',
  name: '6号機（2018年2月以降の規則）',
  maxBet: 3,
  maxPayPerWin: 15,
  maxSymbolsPerReel: 21,
  maxSymbolKinds: 10,
  maxSettings: 6,
  minReplayProb: 10 / 73,
  tests: [
    { games: 400, lo: 1 / 3, hi: 2.2 },
    { games: 1600, lo: 2 / 5, hi: 1.5 },
    { games: 6000, lo: 1 / 2, hi: 1.26 },
    { games: 17500, lo: 3 / 5, hi: 1.15 },
  ],
  roleRatioGames: 6000,
  maxRoleRatio: 0.7,
  maxType1RoleRatio: 0.6,
  winComboMin: 11 / 100,
  winComboMax: 40 / 100,
  replayComboMin: 1 / 145,
  bbComboMax: 1 / 1500, // BB over 225 medals (interpretation of 別表第5 ト(ヘ))
  rbComboMax: 1 / 500,
  bbMaxPaidOver: 285,
};

/**
 * 5号機: 別表第5 as in force before 2018-02-01 (e-Gov, version of 2016-06-23, checked 2026-12-15).
 * Comparison with REG_6 and the industry rules of each period: docs/research/regulation.md.
 */
export const REG_5: RegulationProfile = {
  ...REG_6,
  id: '5',
  name: '5号機（2018年1月までの規則）',
  tests: [
    { games: 400, lo: null, hi: 3 },
    { games: 6000, lo: null, hi: 1.5 },
    { games: 17500, lo: 11 / 20, hi: 1.2 },
  ],
  bbComboMax: 1 / 1500, // BB over 360 medals; up to 360 the limit is 2/1500
  bbMaxPaidOver: 465,
};
