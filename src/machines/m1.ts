import { FIVE_LINES, type MachineSpec } from '../engine/types.ts';

/**
 * Machine #1 (draft): current-rule normal machine (A-type), 5 lines, lamp notification.
 * Original reel strips and numbers; not modelled on any real machine.
 */

const SYMBOLS = [
  { id: '7', name: '赤7' },
  { id: 'BR', name: 'BAR' },
  { id: 'PL', name: 'プラム' },
  { id: 'CH', name: 'チェリー' },
  { id: 'SU', name: 'スイカ' },
  { id: 'BL', name: 'ベル' },
  { id: 'RP', name: 'リプレイ' },
];

// strips of the drafts and of the options of 2026-12-15 (m1-final.ts has its own).
// index 0..20; center row shows strip[pos]
const LEFT = ['7', 'RP', 'PL', 'CH', 'BL', 'RP', 'PL', 'SU', 'BR', 'RP', 'PL', '7', 'BL', 'RP', 'PL', 'CH', 'SU', 'RP', 'PL', 'BR', 'BL'];
const CENTER = ['7', 'PL', 'RP', 'BL', 'SU', 'PL', 'RP', 'BR', 'BL', 'PL', 'RP', 'SU', 'BL', 'PL', 'RP', 'BR', 'SU', 'PL', 'RP', 'BL', 'BR'];
const RIGHT = ['7', 'BL', 'RP', 'PL', 'SU', '7', 'RP', 'PL', 'BR', 'BL', 'RP', 'PL', '7', 'BL', 'RP', 'PL', 'SU', 'BR', 'RP', 'PL', 'BL'];

export interface M1Params {
  id: string;
  name: string;
  /** probabilities as 1/x per setting 1..6 */
  bbSingle: number[];
  bbCherry: number[];
  rbSingle: number[];
  rbCherry: number[];
  /** watermelon overlap (none when left out) */
  bbSuika?: number[];
  rbSuika?: number[];
  plum: number[];
  cherry: number[];
  replay: number;
  suika: number;
  bell: number;
  pays: { PL: number; CH: number; SU: number; BL: number; JAC: number };
  bonusBet: number;
  bbEndWhenPaidOver: number;
  rbWins: number;
  priority: MachineSpec['priority'];
  reels?: string[][];
  reach?: MachineSpec['reach'];
}

const w = (x: number) => Math.round(65536 / x);
const ws = (xs: number[]) => xs.map(w);
const all = (x: number) => Array(6).fill(w(x)) as number[];

export function makeM1(p: M1Params): MachineSpec {
  return {
    id: p.id,
    name: p.name,
    regulation: '6.5',
    settings: 6,
    bet: 3,
    symbols: SYMBOLS,
    reels: p.reels ?? [LEFT, CENTER, RIGHT],
    lines: FIVE_LINES,
    roles: [
      { id: 'BB', name: 'BIG', kind: 'BB', pattern: ['7', '7', '7'], pay: 0 },
      { id: 'RB', name: 'REG', kind: 'RB', pattern: ['7', '7', 'BR'], pay: 0 },
      { id: 'RP', name: 'リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'RP'], pay: 0 },
      { id: 'PL', name: 'プラム', kind: 'small', pattern: ['PL', 'PL', 'PL'], pay: p.pays.PL },
      { id: 'CH', name: 'チェリー', kind: 'small', pattern: ['CH', null, null], pay: p.pays.CH },
      { id: 'SU', name: 'スイカ', kind: 'small', pattern: ['SU', 'SU', 'SU'], pay: p.pays.SU },
      { id: 'BL', name: 'ベル', kind: 'small', pattern: ['BL', 'BL', 'BL'], pay: p.pays.BL },
      { id: 'JAC', name: 'ボーナス中小役', kind: 'small', pattern: ['RP', 'PL', 'PL'], pay: p.pays.JAC },
    ],
    lottery: [
      { roles: ['RP'], weights: all(p.replay) },
      { roles: ['PL'], weights: ws(p.plum) },
      { roles: ['CH'], weights: ws(p.cherry) },
      { roles: ['SU'], weights: all(p.suika) },
      { roles: ['BL'], weights: all(p.bell) },
      { roles: ['BB'], weights: ws(p.bbSingle) },
      { roles: ['CH', 'BB'], weights: ws(p.bbCherry) },
      { roles: ['RB'], weights: ws(p.rbSingle) },
      { roles: ['CH', 'RB'], weights: ws(p.rbCherry) },
      ...(p.bbSuika ? [{ roles: ['SU', 'BB'], weights: ws(p.bbSuika) }] : []),
      ...(p.rbSuika ? [{ roles: ['SU', 'RB'], weights: ws(p.rbSuika) }] : []),
    ],
    bb: { bet: p.bonusBet, lottery: [{ roles: ['JAC'], weights: all(1.02) }], endWhenPaidOver: p.bbEndWhenPaidOver },
    rb: { bet: p.bonusBet, lottery: [{ roles: ['JAC'], weights: all(1.02) }], maxWins: p.rbWins, maxGames: 12 },
    priority: p.priority,
    ...(p.reach && { reach: p.reach }),
  };
}

/** first draft numbers, tuned by tools/validate.ts */
export const M1_DRAFT: M1Params = {
  id: 'm1-draft',
  name: '1号機 たたき台',
  bbSingle: [360, 352, 340, 330, 318, 305],
  bbCherry: [1260, 1240, 1200, 1170, 1130, 1092],
  rbSingle: [560, 520, 470, 420, 380, 340],
  rbCherry: [1100, 1000, 900, 800, 700, 620],
  plum: [5.8, 5.78, 5.75, 5.72, 5.68, 5.62],
  cherry: [36, 36, 36, 36, 36, 36],
  replay: 7.29,
  suika: 90,
  bell: 600,
  pays: { PL: 8, CH: 2, SU: 6, BL: 14, JAC: 15 },
  bonusBet: 2,
  bbEndWhenPaidOver: 240,
  rbWins: 6,
  priority: 'bonus-first',
};
