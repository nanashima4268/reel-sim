import type { M2Params } from './m2.ts';
import { M2_A } from './m2-draft.ts';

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
 * Presentation-only tables. They never change the lottery or the AT; they drive the LCD and are
 * the source for the setting estimate (end screens).
 */
export const M2_SHOW = {
  /** fake 前兆 after a weak role that won nothing (chance out of 1), and on any other game */
  fakePre: { cherry: 0.12, suika: 0.2, chance: 0.3, scherry: 0.45, any: 1 / 500 },
  /** fake 前兆 lengths, same feel as the CZ 前兆 */
  fakeLength: [[3, 25], [5, 30], [8, 30], [12, 15]] as [number, number][],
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
