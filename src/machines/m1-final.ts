import type { M1Params } from './m1.ts';

/**
 * Machine #1 「ラッキースワロー」: option B of the comparison with real machines, chosen by the user on
 * 2026-12-16 (docs/decisions/0013-m1-real-machine-feel.md). Odds are 1/x for settings 1..6.
 * Strips: the left BAR has a cherry right under it and a watermelon three above, so aiming the BAR catches both;
 * every reel has a replay and a plum within the 4-symbol slide, and the right reel a watermelon too.
 * `reach`: a watermelon pair, or 7 and BAR in any mix, on the left and center reels with nothing won = a bonus.
 */
export const M1_PARAMS: M1Params = {
  id: 'm1',
  name: '1号機 ラッキースワロー',
  reels: [
    'RP PL SU BR RP SU PL BL RP CH 7 PL RP BL SU PL RP BR CH 7 PL',
    'RP BR SU PL RP PL 7 SU RP BL PL CH RP CH SU PL BL RP BL CH PL',
    'RP PL BL SU RP PL 7 SU RP PL 7 SU RP PL SU BL RP PL BL SU BR',
  ].map((s) => s.split(' ')),
  bbSingle: [431.2, 422.8, 412.2, 397.2, 383.3, 368.2],
  bbCherry: [1500, 1480, 1440, 1400, 1360, 1320],
  bbSuika: [1900, 1900, 1900, 1900, 1900, 1900],
  rbSingle: [736.4, 682.7, 612.5, 541.6, 489.1, 448.9],
  rbCherry: [1700, 1580, 1420, 1280, 1170, 1080],
  rbSuika: [2600, 2400, 2150, 1950, 1800, 1650],
  plum: [6.22, 6.2, 6.18, 6.16, 6.13, 6.1],
  cherry: [36, 36, 36, 36, 36, 36],
  replay: 7.29,
  suika: 56,
  bell: 1200,
  pays: { PL: 8, CH: 2, SU: 6, BL: 14, JAC: 14 },
  bonusBet: 2,
  bbEndWhenPaidOver: 279,
  rbWins: 8,
  priority: 'small-first',
  reach: [['SU', 'SU', null], ['7', '7', null], ['BR', 'BR', null], ['7', 'BR', null], ['BR', '7', null]],
};
