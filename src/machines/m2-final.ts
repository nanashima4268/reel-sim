import type { M2Params } from './m2.ts';
import { M2_A } from './m2-draft.ts';
import type { ShowSpec } from '../engine/show.ts';

/**
 * Machine #2 「紅玉坑道」 (RUBY SHAFT): option 2 (継続で伸ばす) of the gameplay review, chosen by the user on
 * 2026-12-15 (docs/decisions/0003-m2-numbers.md; solved by tools/gameplay-solve.ts). Chances are out of 65536 for
 * settings 1..6. Reels, pays and role odds are those of M2_A; bells are never correct with the left
 * reel first, so normal play loses about 50 medals in 31 games.
 */
export const M2: M2Params = {
  ...M2_A,
  id: 'm2',
  name: '紅玉坑道',
  leftMiss: true,
  // three alike on an inactive line looked like a win that did nothing (docs/specs/engine.md); the 1-medal
  // role lines up a little more often in this shape, which the order-free bell makes up for
  avoidFakeLines: true,
  one: ['BL', 'SU', 'SU'],
  commonBell: 16.6,
  at: {
    zone: {netLimit: 2400, measure: 'low'},
    ceiling: 900,
    normal: {
      cherry: {cz: [2261, 2254, 2268, 2376, 2526, 2517]},
      suika: {cz: [4070, 4058, 4082, 4276, 4548, 4530]},
      chance: {cz: [9948, 9920, 9977, 10453, 11116, 11073]},
      scherry: {cz: [20349, 20290, 20408, 21381, 22738, 22649], at: [3618, 3824, 4063, 4485, 5012, 5234]},
    },
    cz: {
      games: 10,
      success: {
        replay: [4588, 4666, 4745, 4823, 4902, 4981],
        bell: [3277, 3329, 3382, 3434, 3487, 3539],
        common: [3277, 3329, 3382, 3434, 3487, 3539],
        cherry: [32768, 33292, 33817, 34341, 34865, 35389],
        suika: [39322, 39846, 40370, 40894, 41419, 41943],
        chance: [49152, 49807, 50463, 51118, 51773, 52429],
        scherry: [65536, 65536, 65536, 65536, 65536, 65536],
      },
    },
    at: {
      setGames: 50,
      continue: [46137, 46373, 46609, 46845, 47081, 47317],
      add: {
        cherry: {chance: [6554, 6816, 7078, 7340, 7602, 7864], table: [[10, 60], [20, 30], [50, 10]]},
        scherry: {chance: [22938, 23593, 24248, 24904, 25559, 26214], table: [[20, 40], [50, 40], [100, 20]]},
        suika: {chance: [9175, 9437, 9699, 9961, 10224, 10486], table: [[10, 50], [20, 35], [50, 15]]},
        chance: {chance: [11141, 11534, 11928, 12321, 12714, 13107], table: [[10, 50], [30, 40], [50, 10]]},
      },
    },
    pre: {
      cz: [[1, 10], [3, 20], [5, 25], [8, 25], [12, 15], [16, 5]],
      direct: [[8, 15], [16, 35], [24, 30], [32, 20]],
      ceiling: [[4, 40], [8, 60]],
    },
    leftFirst: true,
    high: {
      up: {
        cherry: [16384, 17039, 17695, 18350, 19005, 19661],
        suika: [22938, 23855, 24773, 25690, 26608, 27525],
        chance: [32768, 32768, 32768, 32768, 32768, 32768],
      },
      games: [[20, 50], [30, 30], [50, 20]],
      start: [19661, 20972, 22282, 23593, 24904, 26214],
      normal: {
        cherry: {cz: [8140, 8116, 8163, 8552, 9095, 9060]},
        suika: {cz: [12662, 12625, 12698, 13304, 14148, 14093]},
        chance: {cz: [22610, 22544, 22675, 23757, 25264, 25166], at: [1809, 1912, 2032, 2243, 2506, 2617]},
        scherry: {cz: [33915, 33817, 34013, 35635, 37896, 37749], at: [9044, 9559, 10159, 11213, 12531, 13086]},
      },
    },
  },
};

/**
 * Presentation-only tables (design: docs/specs/presentation.md). They never change the lottery
 * or the AT; they drive the LCD and are the source for the setting estimate (end screens).
 * Lever rows are weights over LEVER_FX: none, lantern, rock, quake, pick white/blue/yellow/red/gold/rainbow.
 */
export const M2_SHOW: ShowSpec = {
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
