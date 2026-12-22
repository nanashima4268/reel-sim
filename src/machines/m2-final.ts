import type { M2FormParams } from './m2.ts';
import { M2_TRIAL_SHOW } from './m2-draft.ts';
import type { ShowSpec } from '../engine/show.ts';

/**
 * Machine #2 「紅玉坑道」 (RUBY SHAFT): option B (規定ゲーム数) of the comparison with real machines, chosen by the
 * user on 2026-12-16 (docs/decisions/0014-m2-real-machine-feel.md). Chances are out of 65536 for settings 1..6.
 * Strips: replay, bell and (right reel) watermelon repeat every 5 symbols; the left BAR has a cherry right under it
 * and a watermelon three above, so aiming the BAR shows the role with the first stop.
 */
export const M2: M2FormParams = {
  id: 'm2',
  name: '紅玉坑道',
  reels: [
    'SU BL RP BR CH XX BL RP SU 7 7 BL RP XX CH 7 BL RP SU XX',
    'RP BL XX CH XX RP BL CH SU 7 RP BL 7 CH XX RP BL CH SU BR',
    'RP BL XX SU BR RP BL CH SU XX RP BL 7 SU XX RP BL 7 SU CH',
  ].map((s) => s.split(' ')),
  pays: { BL: 9, MISS: 1, CH: 2, SU: 3, CE: 1, SE: 1 },
  odds: { replay: 7.29, orderBell: 1.8, commonBell: 13.6, cherry: 75, strongCherry: 420, suika: 90, chance: 78, strongChance: 560, zeroBonus: 20 },
  middleCherry: 4,
  zb: { bet: 3, one: 30, endWhenPaidOver: 0 },
  at: {
    zone: { netLimit: 2400, measure: 'low' },
    ceiling: 900,
    leftFirst: true,
    pre: {
      cz: [[2, 12], [5, 23], [8, 25], [12, 20], [18, 12], [28, 8]],
      direct: [[8, 15], [16, 35], [24, 30], [32, 20]],
      ceiling: [[4, 40], [8, 60]],
    },
    normal: {
      cherry: { cz: [1219, 1159, 1229, 1516, 1779, 2025] },
      suika: { cz: [1828, 1739, 1843, 2274, 2668, 3037] },
      chance: { cz: [1219, 1159, 1229, 1516, 1779, 2025] },
      scherry: { cz: [9141, 8695, 9215, 11371, 13340, 15186], at: [1828, 1913, 2212, 2956, 3735, 4556] },
      schance: { cz: [10157, 9661, 10239, 12634, 14822, 16873], at: [2031, 2125, 2457, 3285, 4150, 5062] },
      ccherry: { at: [65536, 65536, 65536, 65536, 65536, 65536] },
    },
    high: {
      up: {
        cherry: [19661, 20447, 21234, 22020, 22807, 23593],
        suika: [24904, 25821, 26739, 27656, 28574, 29491],
        chance: [16384, 17039, 17695, 18350, 19005, 19661],
      },
      games: [[20, 50], [30, 30], [50, 20]],
      start: [13107, 14156, 15204, 16253, 17302, 18350],
      normal: {
        cherry: { cz: [4469, 4251, 4505, 5559, 6522, 7424] },
        suika: { cz: [6094, 5797, 6144, 7580, 8893, 10124] },
        chance: { cz: [4063, 3865, 4096, 5054, 5929, 6749] },
        scherry: { cz: [15235, 14492, 15359, 18951, 22233, 25309], at: [4063, 4251, 4915, 6570, 8300, 10124] },
        schance: { cz: [16251, 15458, 16383, 20214, 23716, 26997], at: [4469, 4676, 5406, 7227, 9131, 11136] },
        ccherry: { at: [65536, 65536, 65536, 65536, 65536, 65536] },
      },
    },
    cz: {
      games: 10,
      success: {
        replay: [4588, 4666, 4745, 4823, 4902, 4981],
        bell: [3277, 3329, 3382, 3434, 3487, 3539],
        common: [3277, 3329, 3382, 3434, 3487, 3539],
        cherry: [32768, 33292, 33817, 34341, 34865, 35389],
        suika: [39322, 39846, 40370, 40894, 41419, 41943],
        chance: [29491, 30015, 30540, 31064, 31588, 32113],
        scherry: [65536, 65536, 65536, 65536, 65536, 65536],
        schance: [65536, 65536, 65536, 65536, 65536, 65536],
        ccherry: [65536, 65536, 65536, 65536, 65536, 65536],
      },
    },
    at: {
      setGames: 50,
      continue: [44040, 44342, 44643, 44945, 45246, 45548],
      add: {
        cherry: { chance: [6554, 6816, 7078, 7340, 7602, 7864], table: [[10, 60], [20, 30], [50, 10]] },
        suika: { chance: [9175, 9437, 9699, 9961, 10224, 10486], table: [[10, 50], [20, 35], [50, 15]] },
        chance: { chance: [5243, 5505, 5767, 6029, 6291, 6554], table: [[10, 60], [30, 30], [50, 10]] },
        scherry: { chance: [26214, 26870, 27525, 28180, 28836, 29491], table: [[20, 40], [50, 40], [100, 20]] },
        schance: { chance: [29491, 30147, 30802, 31457, 32113, 32768], table: [[30, 40], [50, 40], [100, 20]] },
        ccherry: { chance: [65536, 65536, 65536, 65536, 65536, 65536], table: [[200, 1]] },
      },
    },
    ceilingShort: 500,
    counts: {
      table: [[100, 20], [250, 30], [400, 14], [600, 36]],
      pull: { chance: [6554, 7078, 7602, 8126, 8651, 9175], games: [[8, 40], [16, 40], [28, 20]] },
    },
  },
};

/** a strong role in the normal state */
const STRONG = { lose: [160, 50, 50, 400, 100, 90, 50, 42, 16, 0], win: M2_TRIAL_SHOW.lever.normal.scherry.win };
/** 中段チェリー always wins */
const CERTAIN = { lose: [0, 0, 0, 1, 0, 0, 0, 0, 0, 0], win: [0, 0, 0, 2, 0, 0, 0, 0, 5, 3] };

/**
 * Presentation-only tables (design: docs/specs/presentation.md). They never change the lottery
 * or the AT; they drive the LCD and are the source for the setting estimate (end screens).
 * Rows not named here are those of the trial options.
 */
export const M2_SHOW: ShowSpec = {
  ...M2_TRIAL_SHOW,
  /** one 55-80 %, two 90-96 %, three certain on real machines (docs/research/show-timing.md) */
  rushUps: { real: [30, 40, 22, 8], fake: [70, 27, 3, 0] },
  /** 1.9 s and 1.3-3.7 s on real machines, 1-2 s before an add (docs/research/show-timing.md); the larger the add, the longer (design) */
  hold: { ...M2_TRIAL_SHOW.hold, pre: [1400, 2400], judge: [1400, 2400], add: [{ from: 100, ms: [1500, 2200] }, { from: 50, ms: [900, 1500] }, { from: 0, ms: [400, 900] }] },
  /** fake 前兆 after a role that won nothing (chance out of 1), and on any other game */
  fakePre: { cherry: 0.1, suika: 0.16, chance: 0.1, scherry: 0.45, schance: 0.5, ccherry: 0, any: 1 / 700 },
  lever: {
    // the roles win less often than in the trial options (規定ゲーム数 gives part of the CZ), so their losing rows are calmer
    normal: {
      weak: { ...M2_TRIAL_SHOW.lever.normal.weak, lose: [9620, 300, 40, 10, 30, 6, 4, 1, 0, 0] },
      cherry: { ...M2_TRIAL_SHOW.lever.normal.cherry, lose: [345, 150, 370, 20, 90, 28, 5, 0, 0, 0] },
      suika: { ...M2_TRIAL_SHOW.lever.normal.suika, lose: [360, 150, 320, 30, 90, 35, 9, 1, 0, 0] },
      chance: { lose: [390, 120, 250, 80, 90, 35, 9, 1, 0, 0], win: [150, 80, 200, 100, 120, 100, 100, 90, 45, 20] },
      scherry: STRONG,
      schance: STRONG,
      ccherry: CERTAIN,
    },
    pre: { ...M2_TRIAL_SHOW.lever.pre, schance: M2_TRIAL_SHOW.lever.pre.scherry, ccherry: CERTAIN },
    cz: { ...M2_TRIAL_SHOW.lever.cz, schance: M2_TRIAL_SHOW.lever.cz.scherry, ccherry: CERTAIN },
    at: { ...M2_TRIAL_SHOW.lever.at, schance: M2_TRIAL_SHOW.lever.at.scherry, ccherry: CERTAIN },
  },
  ore: { ...M2_TRIAL_SHOW.ore, chance: M2_TRIAL_SHOW.ore.cherry, schance: M2_TRIAL_SHOW.ore.scherry, ccherry: M2_TRIAL_SHOW.ore.scherry },
  /** the strong roles; the weak ones are told by how they stop */
  flash: ['scherry', 'schance', 'ccherry'],
};
