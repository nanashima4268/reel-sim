import type { LeverRow } from '../engine/show.ts';
import type { FoxShowSpec } from '../engine/show-m3.ts';

/**
 * Machine #3's presentation tables (design: docs/specs/presentation-m3.md, decisions 0021 and 0024). They never change the
 * lottery or the ART; every share is a design value checked by `node tools/show-report-m3.ts`.
 * Lever rows are weights over FOX_FX: none, lantern, drum, dark, mask cut-in white/blue/yellow/red/gold/rainbow.
 */
const row = (lose: number[], win: number[]): LeverRow => ({ lose, win });
const STRONG = row([100, 50, 50, 400, 100, 120, 100, 80, 0, 0], [50, 30, 30, 350, 60, 90, 120, 150, 90, 30]);
const STRONG_PRE = row([80, 50, 50, 400, 100, 120, 110, 90, 0, 0], [50, 30, 30, 350, 60, 90, 120, 150, 90, 30]);
const RARE_ART = row([300, 150, 250, 50, 150, 80, 20, 0, 0, 0], [150, 80, 150, 100, 120, 120, 120, 100, 50, 10]);

export const M3_SHOW: FoxShowSpec = {
  fakePre: { cherry: 0.08, suika: 0.12, chance: 0.25, scherry: 0.3, ssuika: 0.3, any: 1 / 400 },
  /** at most 16 games: a real 前兆 can last 24 */
  fakeLength: [[3, 25], [5, 25], [8, 30], [12, 15], [16, 5]],
  quietFake: 0.3,
  deepUp: { real: 0.45, fake: 0.12 },
  rushTitle: { real: [7, 13, 25, 30, 15, 5], fake: [50, 38, 27, 14, 2, 0] },
  /** one 55-80 %, two 90-96 %, three certain on real machines (docs/research/presentation.md) */
  rushUps: { real: [30, 40, 22, 8], fake: [168, 29, 3, 0] },
  lever: {
    normal: {
      weak: row([9600, 300, 40, 10, 34, 10, 8, 3, 1, 0], [5000, 1000, 600, 600, 600, 600, 600, 600, 300, 100]),
      cherry: row([300, 150, 350, 20, 120, 50, 10, 0, 0, 0], [150, 80, 250, 60, 120, 100, 100, 80, 40, 20]),
      suika: row([300, 150, 300, 30, 120, 70, 25, 5, 0, 0], [150, 70, 200, 70, 110, 110, 110, 100, 60, 20]),
      chance: row([200, 100, 150, 250, 120, 100, 60, 20, 0, 0], [100, 50, 100, 250, 90, 100, 110, 120, 60, 20]),
      scherry: STRONG,
      ssuika: STRONG,
    },
    pre: {
      weak: row([700, 120, 60, 30, 60, 25, 5, 0, 0, 0], [600, 120, 70, 50, 70, 45, 25, 15, 4, 1]),
      cherry: row([250, 150, 300, 40, 130, 80, 40, 10, 0, 0], [150, 80, 250, 60, 120, 100, 100, 80, 40, 20]),
      suika: row([250, 150, 250, 50, 130, 90, 60, 20, 0, 0], [150, 70, 200, 70, 110, 110, 110, 100, 60, 20]),
      chance: row([150, 100, 150, 250, 120, 120, 80, 30, 0, 0], [100, 50, 100, 250, 90, 100, 110, 120, 60, 20]),
      scherry: STRONG_PRE,
      ssuika: STRONG_PRE,
    },
    art: {
      weak: row([930, 50, 10, 0, 10, 0, 0, 0, 0, 0], [930, 50, 10, 0, 10, 0, 0, 0, 0, 0]),
      cherry: RARE_ART,
      suika: RARE_ART,
      chance: RARE_ART,
      scherry: row([200, 100, 150, 150, 150, 150, 100, 0, 0, 0], [100, 50, 100, 150, 100, 120, 130, 150, 80, 20]),
      ssuika: row([200, 100, 150, 150, 150, 150, 100, 0, 0, 0], [100, 50, 100, 150, 100, 120, 130, 150, 80, 20]),
    },
  },
  lamp: { weak: [985, 15, 0], cherry: [300, 600, 100], suika: [300, 600, 100], chance: [200, 400, 400], scherry: [100, 300, 600], ssuika: [100, 300, 600] },
  /** the strong roles; the weak ones are told by how they stop */
  flash: ['scherry', 'ssuika', 'chance'],
  bonus: { plain: [1, 2, 1], other: [1, 2] },
  bonusRush: [[1, 40], [3, 60]],
  mask: { pre: { win: [20, 35, 45], lose: [69, 23, 8] }, battle: { win: [20, 35, 45], lose: [54, 35, 11] } },
  artNotice: { chance: 0.25, rainbowFrom: 50 },
  judge: { cont: [120, 200, 280, 240, 110, 50], end: [324, 320, 235, 108, 13, 0] },
  /** the pause before a result: 1.3-3.7 s on machines of 2010 (docs/research/lcd-motion-2010.md) */
  hold: { pre: [1300, 2600], battle: [1500, 3000], stop: [300, 900] },
  sceneGames: 16,
  /** 夜店通り / 鎮守の森: the forest is likelier in 高確 */
  highScene: { low: [75, 25], high: [35, 65] },
  /** three fires only in 高確 */
  fires: { tags: ['cherry', 'suika', 'scherry', 'ssuika', 'chance'], games: 3, low: [70, 30, 0], high: [20, 45, 35] },
};
