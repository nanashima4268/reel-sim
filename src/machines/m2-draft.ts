import type { ShowSpec } from '../engine/show.ts';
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

/**
 * Presentation of the two trial options: the tables of 2026-12-15 (the 1-medal role needs its flash there).
 * Presentation-only tables (design: docs/specs/presentation.md). They never change the lottery
 * or the AT; they drive the LCD and are the source for the setting estimate (end screens).
 * Lever rows are weights over LEVER_FX: none, lantern, rock, quake, pick white/blue/yellow/red/gold/rainbow.
 */
export const M2_TRIAL_SHOW: ShowSpec = {
  /** fake 前兆 after a weak role that won nothing (chance out of 1), and on any other game */
  fakePre: { cherry: 0.12, suika: 0.2, chance: 0.3, scherry: 0.45, any: 1 / 650 },
  /** fake 前兆 lengths (at most 12 games; a real 前兆 can last up to 32) */
  fakeLength: [[3, 25], [5, 30], [8, 30], [12, 15]],
  quietFake: 0.3,
  deepUp: { real: 0.45, fake: 0.12 },
  rushTitle: { real: [7, 13, 25, 30, 15, 5], fake: [50, 38, 27, 14, 2, 0] },
  lever: {
    normal: {
      weak: { lose: [9600, 300, 40, 10, 40, 10, 11, 5, 1, 0], win: [5000, 1000, 600, 600, 600, 600, 600, 600, 300, 100] },
      cherry: { lose: [300, 150, 350, 20, 120, 50, 10, 0, 0, 0], win: [150, 80, 250, 60, 120, 100, 100, 80, 40, 20] },
      suika: { lose: [300, 150, 300, 30, 120, 70, 25, 5, 0, 0], win: [150, 70, 200, 70, 110, 110, 110, 100, 60, 20] },
      chance: { lose: [200, 100, 150, 250, 120, 100, 60, 20, 0, 0], win: [100, 50, 100, 250, 90, 100, 110, 120, 60, 20] },
      scherry: { lose: [100, 50, 50, 400, 100, 120, 100, 80, 0, 0], win: [50, 30, 30, 350, 60, 90, 120, 150, 90, 30] },
    },
    pre: {
      weak: { lose: [700, 120, 60, 30, 60, 25, 5, 0, 0, 0], win: [600, 120, 70, 50, 70, 45, 25, 15, 4, 1] },
      cherry: { lose: [250, 150, 300, 40, 130, 80, 40, 10, 0, 0], win: [150, 80, 250, 60, 120, 100, 100, 80, 40, 20] },
      suika: { lose: [250, 150, 250, 50, 130, 90, 60, 20, 0, 0], win: [150, 70, 200, 70, 110, 110, 110, 100, 60, 20] },
      chance: { lose: [150, 100, 150, 250, 120, 120, 80, 30, 0, 0], win: [100, 50, 100, 250, 90, 100, 110, 120, 60, 20] },
      scherry: { lose: [80, 50, 50, 400, 100, 120, 110, 90, 0, 0], win: [50, 30, 30, 350, 60, 90, 120, 150, 90, 30] },
    },
    cz: {
      weak: { lose: [800, 120, 40, 10, 25, 5, 0, 0, 0, 0], win: [300, 100, 80, 80, 100, 100, 100, 80, 40, 20] },
      cherry: { lose: [300, 100, 200, 100, 150, 100, 50, 0, 0, 0], win: [100, 50, 150, 150, 100, 120, 130, 120, 60, 20] },
      suika: { lose: [300, 100, 200, 100, 150, 100, 50, 0, 0, 0], win: [100, 50, 150, 150, 100, 120, 130, 120, 60, 20] },
      chance: { lose: [300, 100, 200, 100, 150, 100, 50, 0, 0, 0], win: [100, 50, 150, 150, 100, 120, 130, 120, 60, 20] },
      scherry: { lose: [0, 0, 0, 200, 0, 100, 200, 250, 200, 50], win: [0, 0, 0, 200, 0, 100, 200, 250, 200, 50] },
    },
    at: {
      weak: { lose: [930, 50, 10, 0, 10, 0, 0, 0, 0, 0], win: [930, 50, 10, 0, 10, 0, 0, 0, 0, 0] },
      cherry: { lose: [300, 150, 250, 50, 150, 80, 20, 0, 0, 0], win: [150, 80, 150, 100, 120, 120, 120, 100, 50, 10] },
      suika: { lose: [300, 150, 250, 50, 150, 80, 20, 0, 0, 0], win: [150, 80, 150, 100, 120, 120, 120, 100, 50, 10] },
      chance: { lose: [300, 150, 250, 50, 150, 80, 20, 0, 0, 0], win: [150, 80, 150, 100, 120, 120, 120, 100, 50, 10] },
      scherry: { lose: [200, 100, 150, 150, 150, 150, 100, 0, 0, 0], win: [100, 50, 100, 150, 100, 120, 130, 150, 80, 20] },
    },
  },
  ore: { weak: [985, 15, 0], cherry: [300, 600, 100], suika: [300, 600, 100], chance: [200, 400, 400], scherry: [100, 300, 600] },
  flash: ['chance', 'scherry'],
  atNotice: { chance: 0.25, rainbowFrom: 100 },
  judge: { cont: [120, 200, 280, 240, 110, 50], end: [322, 345, 234, 85, 14, 0] },
  hold: { pre: [400, 1200], cz: [300, 1200], judge: [600, 1500] },
  sceneGames: 16,
  scenes: 2,
  /** 坑口 / 坑道: the second scene is likelier in 高確 */
  highScene: { low: [75, 25], high: [30, 70] },
  /**
   * AT end screens, weights out of 1000 per setting 1..6. `min` = lowest setting the screen allows
   * (a guarantee shown to the player).
   */
  endScreens: [
    { id: 'default', name: 'いつもの坑夫たち', hint: '示唆なし', min: 1, w: [700, 680, 690, 650, 640, 600] },
    { id: 'odd', name: '青い原石', hint: '奇数設定を示唆', min: 1, w: [120, 90, 120, 90, 120, 90] },
    { id: 'even', name: '緑の原石', hint: '偶数設定を示唆', min: 1, w: [90, 120, 90, 120, 90, 120] },
    { id: 'high', name: '紫の原石', hint: '高設定を示唆', min: 1, w: [90, 90, 80, 100, 100, 110] },
    { id: 'ge2', name: '銀のトロッコ', hint: '設定2以上確定', min: 2, w: [0, 20, 20, 20, 20, 20] },
    { id: 'ge4', name: '金のトロッコ', hint: '設定4以上確定', min: 4, w: [0, 0, 0, 20, 20, 25] },
    { id: 'ge5', name: '虹の結晶', hint: '設定5以上確定', min: 5, w: [0, 0, 0, 0, 10, 15] },
    { id: 'six', name: '紅玉の王冠', hint: '設定6確定', min: 6, w: [0, 0, 0, 0, 0, 20] },
  ],
};
