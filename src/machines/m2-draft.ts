import { type M2Params, per } from './m2.ts';

/** setting 1 to 6, evenly spaced */
const spread = (a: number, b: number) => [0, 1, 2, 3, 4, 5].map((i) => a + ((b - a) * i) / 5);

/** Option A: about +3 medals per AT game, no losing stretches inside AT. */
export const M2_A: M2Params = {
  id: 'm2-a',
  name: '2号機 案A（純増 約3枚）',
  pays: { BL: 9, ONE: 1, CH: 1, SCH: 2, SU: 3 },
  replay: 7.29,
  orderBell: 1.82,
  commonBell: 16,
  missPays: true,
  cherry: [60, 60, 59, 58, 57, 56],
  strongCherry: [260, 255, 250, 245, 240, 230],
  suika: [80, 80, 80, 79, 78, 76],
  chance: [200, 200, 195, 190, 185, 180],
  zeroBonus: 20,
  zb: { bet: 3, one: 30, endWhenPaidOver: 0 },
  at: {
    zone: { netLimit: 2400, measure: 'low' },
    ceiling: 900,
    normal: {
      replay: { cz: per(spread(1 / 1087, 1 / 1000)) },
      bell: { cz: per(spread(1 / 1957, 1 / 1739)) },
      cherry: { cz: per(spread(0.092, 0.12)) },
      scherry: { cz: per(spread(0.414, 0.46)), at: per(spread(0.1, 0.13)) },
      suika: { cz: per(spread(0.156, 0.193)) },
      chance: { cz: per(spread(0.239, 0.276)) },
    },
    cz: {
      games: 10,
      success: {
        replay: per(spread(0.03, 0.034)),
        bell: per(spread(0.02, 0.023)),
        cherry: per(spread(0.4, 0.45)),
        scherry: per(spread(1, 1)),
        suika: per(spread(0.5, 0.55)),
        chance: per(spread(0.6, 0.66)),
      },
    },
    at: {
      setGames: 50,
      continue: per(spread(0.45, 0.55)),
      add: {
        cherry: { chance: per(spread(0.1, 0.12)), table: [[10, 60], [20, 30], [50, 10]] },
        scherry: { chance: per(spread(0.35, 0.4)), table: [[20, 40], [50, 40], [100, 20]] },
        suika: { chance: per(spread(0.14, 0.16)), table: [[10, 50], [20, 35], [50, 15]] },
        chance: { chance: per(spread(0.17, 0.2)), table: [[10, 50], [30, 40], [50, 10]] },
      },
    },
  },
};

/** Option B: about +7 medals per AT game in short sets, with non-navigated stretches between sets. */
export const M2_B: M2Params = {
  ...M2_A,
  id: 'm2-b',
  name: '2号機 案B（高純増 約7枚）',
  pays: { ...M2_A.pays, BL: 15 },
  orderBell: 1 / 0.65,
  commonBell: 0,
  missPays: false,
  zeroBonus: 8,
  zb: { bet: 3, one: 30, endWhenPaidOver: 0 },
  at: {
    ...M2_A.at,
    at: {
      setGames: 30,
      gapGames: 20,
      continue: per(spread(0.27, 0.38)),
      add: {
        cherry: { chance: per(spread(0.1, 0.12)), table: [[5, 60], [10, 30], [30, 10]] },
        scherry: { chance: per(spread(0.35, 0.4)), table: [[10, 40], [30, 40], [50, 20]] },
        suika: { chance: per(spread(0.14, 0.16)), table: [[5, 50], [10, 35], [30, 15]] },
        chance: { chance: per(spread(0.17, 0.2)), table: [[5, 50], [15, 40], [30, 10]] },
      },
    },
  },
};
