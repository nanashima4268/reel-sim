import { per } from './m2.ts';
import type { M3FormParams } from './m3.ts';

/** setting 1 to 6, evenly spaced */
const spread = (a: number, b: number) => [0, 1, 2, 3, 4, 5].map((i) => a + ((b - a) * i) / 5);
/** probabilities written as 1/x, evenly spaced */
const inv = (a: number, b: number) => spread(1 / a, 1 / b).map((x) => 1 / x);
/** scale of every chance of winning ART, setting 1 and 6: solved for rates of 97.8% and 108.3% */
const K = spread(0.8773, 0.9441);
const won = (x: number) => per(K.map((k) => k * x));
/** games added during ART: 10 / 30 / 50 by weight */
const add = (a: number, b: number, c: number): [number, number][] => [[10, a], [30, b], [50, c]];

/**
 * Machine #3「狐宵祭」: option B (変則ライン) of the comparison with real machines of 2009-2010, chosen by the user
 * on 2026-12-16 (docs/decisions/0015-m3-real-machine-feel.md). Strips: replay and bell at most 5 apart; a cherry
 * right under the left BAR and a watermelon three above, so aiming the BAR shows the role with the first stop.
 */
export const M3: M3FormParams = {
  id: 'm3',
  name: '狐宵祭',
  reels: [
    'SU RP BL BR CH SU RP BL BR SU RP XX BL RP 7 BL 7 CH RP XX BL',
    'RP CH BR BL SU RP XX CH BL RP 7 BR BL RP SU BL XX CH RP XX BL',
    'BL RP CH XX BL SU RP SU BR BL RP BR SU 7 BL RP BL RP XX SU 7',
  ].map((s) => s.split(' ')),
  pays: { BL: 9, MISS: 1, ONE: 1, CH: 2, SU: 5 },
  orderBell: 5.05,
  commonBell: 18.5,
  rare: { cherry: inv(80, 76), scherry: inv(300, 280), suika: inv(110, 105), ssuika: inv(420, 390), chance: inv(250, 235) },
  up: 9,
  highReplay: 1.43,
  bb: inv(375, 345),
  rb: inv(750, 640),
  withRare: { cherry: 0.08, scherry: 0.12, suika: 0.08, ssuika: 0.17, chance: 0.2 },
  bbPaidOver: 297,
  reach: [['BR', '7', null], ['BR', 'BR', null], ['7', 'BR', null], ['7', '7', null]],
  art: {
    highRt: 'high',
    waitRt: 'wait',
    setGames: 50,
    continue: per(spread(0.5, 0.52)),
    normal: { cherry: won(0.006), scherry: won(0.08), suika: won(0.02), ssuika: won(0.15), chance: won(0.1) },
    high: {
      up: { cherry: per(spread(0.1, 0.12)), suika: per(spread(0.3, 0.36)), chance: per(spread(0.5, 0.5)), scherry: per(spread(0.5, 0.5)), ssuika: per(spread(0.5, 0.5)) },
      games: [[20, 50], [30, 35], [50, 15]],
      normal: { cherry: won(0.08), suika: won(0.2), scherry: won(0.5), ssuika: won(0.6), chance: won(0.5) },
      afterBonus: per(spread(0.4, 0.45)),
    },
    pre: [[4, 10], [8, 25], [12, 30], [16, 25], [24, 10]],
    bonus: { BB: won(0.3), RB: won(0.25) },
    bonusAdd: { BB: 30, RB: 20 },
    add: {
      cherry: { chance: per(spread(0.1, 0.12)), table: add(75, 20, 5) },
      suika: { chance: per(spread(0.2, 0.24)), table: add(65, 25, 10) },
      scherry: { chance: per(spread(0.6, 0.6)), table: add(40, 35, 25) },
      ssuika: { chance: per(spread(0.6, 0.6)), table: add(40, 35, 25) },
      chance: { chance: per(spread(0.4, 0.45)), table: add(50, 35, 15) },
    },
    ceiling: 1000,
  },
};
