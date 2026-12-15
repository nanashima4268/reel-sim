import { per } from './m2.ts';
import type { M3Params } from './m3.ts';
import { M3_B } from './m3-draft.ts';

/** setting 1 to 6, evenly spaced */
const spread = (a: number, b: number) => [0, 1, 2, 3, 4, 5].map((i) => a + ((b - a) * i) / 5);
/** scale of every chance of winning ART, setting 1 and 6 (solved for the target rates: tools/tune-m3.ts) */
const K = spread(1, 1);
const won = (x: number) => per(K.map((k) => k * x));

/**
 * Machine #3「狐宵祭」: option 2 of the drafts shaped like a machine of around 2010 (docs/specs/machines.md):
 * 50-game sets that end in a continuation duel, hidden low/high states, and a 前兆 before the ART
 * is announced. The lottery is the draft's.
 */
export const M3: M3Params = {
  ...M3_B,
  id: 'm3',
  name: '狐宵祭',
  art: {
    ...M3_B.art,
    setGames: 50,
    continue: per(spread(0.5, 0.52)),
    normal: { cherry: won(0.006), suika: won(0.02), chance: won(0.1) },
    high: {
      up: { cherry: per(spread(0.1, 0.12)), suika: per(spread(0.3, 0.36)), chance: per(spread(0.5, 0.5)) },
      games: [[20, 50], [30, 35], [50, 15]],
      normal: { cherry: won(0.08), suika: won(0.3), chance: won(0.6) },
      afterBonus: per(spread(0.4, 0.45)),
    },
    pre: [[4, 10], [8, 25], [12, 30], [16, 25], [24, 10]],
  },
};
