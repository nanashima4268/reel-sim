import type { M2Params } from './m2.ts';
import { M2_A } from './m2-draft.ts';
import type { ShowSpec } from '../engine/show.ts';

export const PRE_BOOST = 1.03;
const boost = (p: number[]) => p.map((x) => Math.min(65536, Math.round(x * PRE_BOOST)));

/**
 * Machine #2 「紅玉坑道」 (RUBY SHAFT): option A numbers chosen by the user on 2026-12-14,
 * plus 前兆 (games between winning and the start of CZ/AT).
 */
export const M2: M2Params = {
  ...M2_A,
  id: 'm2',
  name: '紅玉坑道',
  at: {
    ...M2_A.at,
    // 前兆 games draw nothing new, so normal-state chances are raised to keep option A's rates
    normal: Object.fromEntries(
      Object.entries(M2_A.at.normal).map(([tag, v]) => [tag, { cz: v.cz && boost(v.cz), at: v.at && boost(v.at) }]),
    ),
    pre: {
      cz: [[1, 10], [3, 20], [5, 25], [8, 25], [12, 15], [16, 5]],
      direct: [[8, 15], [16, 35], [24, 30], [32, 20]],
      ceiling: [[4, 40], [8, 60]],
    },
  },
};

/**
 * Presentation-only tables (design: docs/presentation/design.md). They never change the lottery
 * or the AT; they drive the LCD and are the source for the setting estimate (end screens).
 * Lever rows are weights over LEVER_FX: none, lantern, rock, quake, pick white/blue/yellow/red/gold/rainbow.
 */
export const M2_SHOW: ShowSpec = {
  /** fake 前兆 after a weak role that won nothing (chance out of 1), and on any other game */
  fakePre: { cherry: 0.12, suika: 0.2, chance: 0.3, scherry: 0.45, any: 1 / 500 },
  /** fake 前兆 lengths (at most 12 games; a real 前兆 can last up to 32) */
  fakeLength: [[3, 25], [5, 30], [8, 30], [12, 15]],
  quietFake: 0.3,
  deepUp: { real: 0.45, fake: 0.12 },
  rushTitle: { real: [7, 13, 25, 30, 15, 5], fake: [50, 38, 27, 14, 2, 0] },
  lever: {
    normal: {
      weak: { lose: [9600, 300, 40, 10, 40, 10, 11, 6, 1, 0], win: [5000, 1000, 600, 600, 600, 600, 600, 600, 300, 100] },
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
  judge: { cont: [33, 30, 24, 18, 7, 3], end: [38, 27, 12, 4, 0.5, 0] },
  hold: { pre: [400, 1200], cz: [300, 1200], judge: [600, 1500] },
  sceneGames: 32,
  scenes: 2,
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
