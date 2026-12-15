import { per } from './m2.ts';
import type { M3Params } from './m3.ts';

/** setting 1 to 6, evenly spaced */
const spread = (a: number, b: number) => [0, 1, 2, 3, 4, 5].map((i) => a + ((b - a) * i) / 5);
const inv = (a: number, b: number) => spread(1 / a, 1 / b).map((x) => 1 / x);

const ADD: M3Params['art']['add'] = {
  cherry: { chance: per(spread(0.1, 0.12)), table: [[10, 70], [20, 25], [50, 5]] },
  suika: { chance: per(spread(0.2, 0.24)), table: [[10, 60], [20, 30], [50, 10]] },
  chance: { chance: per(spread(0.4, 0.45)), table: [[10, 40], [30, 40], [50, 20]] },
};

/** what the options share; `k` scales the chances of winning ART (setting 1, setting 6) */
const base = (k: [number, number], setGames = 40, cont: [number, number] = [0.5, 0.54]): Omit<M3Params, 'id' | 'name' | 'orderBell' | 'commonBell' | 'high' | 'bb' | 'rb' | 'bbPaidOver'> => {
  const ks = spread(...k);
  const won = (x: number) => per(ks.map((f) => f * x));
  return {
    bellPay: 15,
    cherry: inv(50, 48),
    suika: inv(90, 85),
    chance: inv(200, 180),
    low: { plain: 10, up: 25 },
    withRole: { cherry: 0.2, suika: 0.2, chance: 0.2 },
    art: {
      highRt: 'high',
      setGames,
      continue: per(spread(...cont)),
      normal: { cherry: won(0.02), suika: won(0.07), chance: won(0.22) },
      bonus: { BB: won(0.4), RB: won(0.3) },
      bonusAdd: { BB: 30, RB: 20 },
      add: ADD,
      ceiling: 1000,
    },
  };
};

/** Option A: long, frequent bonuses carry the machine; a slower ART links them. */
export const M3_A: M3Params = {
  ...base([0.95, 1.22]),
  id: 'm3-a',
  name: '3号機 案1（ボーナス主体）',
  orderBell: 13,
  commonBell: 20,
  high: { plain: 2.9, down: 2.6 },
  bb: inv(455, 430),
  rb: inv(900, 800),
  bbPaidOver: 330,
};

/** Option B: bonuses and ART share the medals. */
export const M3_B: M3Params = {
  ...base([1.1, 1.19]),
  id: 'm3-b',
  name: '3号機 案2（均衡）',
  orderBell: 10.8,
  commonBell: 22,
  high: { plain: 2.6, down: 2.4 },
  bb: inv(460, 430),
  rb: inv(850, 740),
  bbPaidOver: 240,
};

/** Option C: rare bonuses, a faster and longer ART. */
export const M3_C: M3Params = {
  ...base([0.85, 0.96], 50, [0.62, 0.66]),
  id: 'm3-c',
  name: '3号機 案3（ART主体）',
  orderBell: 9.8,
  commonBell: 17.4,
  high: { plain: 2.75, down: 2.4 },
  bb: inv(900, 840),
  rb: inv(1300, 1100),
  bbPaidOver: 240,
};
