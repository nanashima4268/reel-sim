import type { M1Params } from './m1.ts';

/**
 * Machine #1 「ラッキースワロー」: option B of the gameplay review, chosen by the user on 2026-12-15
 * (docs/decisions/0002-m1-numbers.md; solved by tools/gameplay-solve.ts). Odds are 1/x for settings 1..6.
 * `reach`: 7 or BAR side by side on the left and center reels with nothing won = a bonus.
 */
export const M1_PARAMS: M1Params = {
  id: 'm1',
  name: '1号機 ラッキースワロー',
  bbSingle: [370.9, 365.9, 360.9, 355.2, 350.2, 345.3],
  bbCherry: [1250, 1230, 1210, 1180, 1160, 1140],
  rbSingle: [652.7, 599.1, 543.5, 490.1, 450, 425.6],
  rbCherry: [1350, 1250, 1130, 1010, 900, 810],
  plum: [5.668, 5.599, 5.53, 5.508, 5.498, 5.493],
  cherry: [36, 36, 36, 36, 36, 36],
  replay: 7.29,
  suika: 90,
  bell: 600,
  pays: {PL: 8, CH: 2, SU: 6, BL: 14, JAC: 15},
  bonusBet: 2,
  bbEndWhenPaidOver: 240,
  rbWins: 6,
  priority: 'bonus-first',
  reach: [['7', '7', null], ['7', 'BR', null], ['BR', '7', null], ['BR', 'BR', null]],
};
