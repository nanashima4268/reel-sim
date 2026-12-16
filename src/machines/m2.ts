import { ORDERS } from '../engine/control.ts';
import { FIVE_LINES, type AtSpec, type LotteryEntry, type MachineSpec, type PerSetting } from '../engine/types.ts';

/**
 * Machine #2 (draft): current-rule AT machine, medal-less, center line only.
 * Six-way stop-order bells, a zero bonus that the control keeps held, AT on top.
 * Original reel strips and numbers; not modelled on any real machine.
 */

const SYMBOLS = [
  { id: '7', name: '赤7' },
  { id: 'BR', name: 'BAR' },
  { id: 'BL', name: 'ベル' },
  { id: 'RP', name: 'リプレイ' },
  { id: 'SU', name: 'スイカ' },
  { id: 'CH', name: 'チェリー' },
];

// index 0..20; center row shows strip[pos]. Replay and bell are at most 4 apart on every reel,
// so both line up from any press within the 4-symbol slide.
const LEFT = 'RP BL SU CH RP BL 7 BL RP BL SU RP BL BR RP BL CH SU RP BL SU'.split(' ');
const CENTER = 'RP BL SU BL RP BL 7 RP BL SU BR RP BL CH RP BL SU RP BL SU BL'.split(' ');
const RIGHT = 'RP BL SU 7 RP BL BL RP SU BL BR RP BL SU RP BL CH RP BL SU BL'.split(' ');

export interface M2Params {
  id: string;
  name: string;
  pays: { BL: number; ONE: number; CH: number; SCH: number; SU: number };
  /** probabilities as 1/x */
  replay: number;
  /** all six stop-order bells together */
  orderBell: number;
  /** order-free bell (0 = none) */
  commonBell: number;
  /** what a wrong order shows: the 1-medal role or nothing */
  missPays: boolean;
  /** no bell is correct with the left reel first (the same total odds go to the other four orders) */
  leftMiss?: boolean;
  /** symbols of the 1-medal role (default SU-BL-SU) */
  one?: [string, string, string];
  avoidFakeLines?: boolean;
  cherry: number[];
  strongCherry: number[];
  suika: number[];
  chance: number[];
  zeroBonus: number;
  /** zero bonus: bet, in-bonus 1-medal role probability (1/x), ends once paid over */
  zb: { bet: number; one: number; endWhenPaidOver: number };
  at: AtSpec;
}

const w = (x: number) => (x > 0 ? Math.round(65536 / x) : 0);
const all = (x: number) => Array(6).fill(w(x)) as number[];
const ws = (xs: number[]) => xs.map(w);
export const per = (xs: number[]): PerSetting => xs.map((x) => (x <= 0 ? 0 : x >= 1 ? 65536 : Math.round(65536 * x)));
export const ORDER_NAMES = ORDERS.map((o) => o.map((r) => 'LCR'[r]).join(''));

export function makeM2(p: M2Params): MachineSpec {
  const orders = p.leftMiss ? ORDER_NAMES.filter((o) => o[0] !== 'L') : ORDER_NAMES;
  const bell6 = Math.floor(w(p.orderBell) / orders.length);
  const bells: LotteryEntry[] = orders.map((o) => ({
    roles: p.missPays ? ['BL', 'ONE'] : ['BL'],
    weights: Array(6).fill(bell6),
    order: { correct: [o], hit: ['BL'], miss: p.missPays ? ['ONE'] : [] },
    tag: 'bell',
  }));
  return {
    id: p.id,
    name: p.name,
    regulation: '6.5',
    settings: 6,
    bet: 3,
    symbols: SYMBOLS,
    reels: [LEFT, CENTER, RIGHT],
    lines: [[1, 1, 1]],
    roles: [
      { id: 'ZB', name: 'ゼロボーナス', kind: 'BB', pattern: ['BR', 'BR', 'BR'], pay: 0, avoid: true },
      { id: 'RP', name: 'リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'RP'], pay: 0 },
      { id: 'BL', name: 'ベル', kind: 'small', pattern: ['BL', 'BL', 'BL'], pay: p.pays.BL },
      { id: 'ONE', name: '1枚役', kind: 'small', pattern: p.one ?? ['SU', 'BL', 'SU'], pay: p.pays.ONE },
      { id: 'CH', name: 'チェリー', kind: 'small', pattern: ['CH', null, null], pay: p.pays.CH },
      { id: 'SCH', name: '強チェリー', kind: 'small', pattern: ['CH', null, 'CH'], pay: p.pays.SCH },
      { id: 'SU', name: 'スイカ', kind: 'small', pattern: ['SU', 'SU', 'SU'], pay: p.pays.SU },
    ],
    lottery: [
      { roles: ['RP'], weights: all(p.replay), tag: 'replay' },
      ...bells,
      ...(p.commonBell > 0 ? [{ roles: ['BL'], weights: all(p.commonBell), tag: 'common' }] : []),
      { roles: ['CH'], weights: ws(p.cherry), tag: 'cherry' },
      { roles: ['CH', 'SCH'], weights: ws(p.strongCherry), tag: 'scherry' },
      { roles: ['SU'], weights: ws(p.suika), tag: 'suika' },
      { roles: ['ONE'], weights: ws(p.chance), tag: 'chance' },
      { roles: ['ZB'], weights: all(p.zeroBonus), tag: 'zb' },
    ],
    bb: { bet: p.zb.bet, lottery: [{ roles: ['ONE'], weights: all(p.zb.one) }], endWhenPaidOver: p.zb.endWhenPaidOver },
    priority: 'small-first',
    ...(p.avoidFakeLines && { avoidFakeLines: true }),
    at: p.at,
  };
}

/** machine #2 since 2026-12-16: 20-symbol strips in a 5-symbol cycle, 5 lines, role strength read from the shape */
export interface M2FormParams {
  id: string;
  name: string;
  reels: string[][];
  /** `MISS` = the 1-medal role of a wrong bell order, CE / SE = the weak / strong chance eye */
  pays: { BL: number; MISS: number; CH: number; SU: number; CE: number; SE: number };
  /** probabilities as 1/x, the same for every setting */
  odds: Record<'replay' | 'orderBell' | 'commonBell' | 'cherry' | 'strongCherry' | 'suika' | 'chance' | 'strongChance' | 'zeroBonus', number>;
  /** 中段チェリー, out of 65536 */
  middleCherry: number;
  zb: { bet: number; one: number; endWhenPaidOver: number };
  at: AtSpec;
}

export function makeM2Form(p: M2FormParams): MachineSpec {
  const special = ['7', 'BR', 'XX'];
  const bell6 = Math.floor(w(p.odds.orderBell) / 4);
  const diagonal: [number, number, string[]][] = [[0, 0, ['BL']], [1, 1, ['BL']], [2, 2, ['BL']]];
  const notMiddle = { cells: [[0, 1, ['CH']]] as [number, number, string[]][], score: -900 };
  return {
    id: p.id,
    name: p.name,
    regulation: '6.5',
    settings: 6,
    bet: 3,
    symbols: [...SYMBOLS, { id: 'XX', name: 'ブランク' }],
    reels: p.reels,
    lines: FIVE_LINES,
    roles: [
      { id: 'ZB', name: 'ゼロボーナス', kind: 'BB', pattern: ['BR', 'BR', 'BR'], pay: 0, avoid: true },
      { id: 'RP', name: 'リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'RP'], pay: 0 },
      { id: 'BL', name: 'ベル', kind: 'small', pattern: ['BL', 'BL', 'BL'], pay: p.pays.BL },
      { id: 'MISS', name: '1枚役', kind: 'small', pattern: ['BL', 'SU', 'RP'], pay: p.pays.MISS },
      { id: 'CH', name: 'チェリー', kind: 'small', pattern: ['CH', null, null], pay: p.pays.CH },
      { id: 'SU', name: 'スイカ', kind: 'small', pattern: ['SU', 'SU', 'SU'], pay: p.pays.SU },
      ...special.map((s, i) => ({ id: `CE${i}`, name: 'チャンス目', kind: 'small' as const, pattern: ['RP', 'RP', s], pay: p.pays.CE })),
      ...['RP', 'BL'].map((s, i) => ({ id: `SE${i}`, name: '強チャンス目', kind: 'small' as const, pattern: ['SU', 'SU', s], pay: p.pays.SE })),
    ],
    lottery: [
      { roles: ['RP'], weights: all(p.odds.replay), tag: 'replay' },
      // left first is never correct: without navigation the left reel must be stopped first (AtSpec.leftFirst)
      ...ORDER_NAMES.filter((o) => o[0] !== 'L').map((o) => ({
        roles: ['BL', 'MISS'],
        weights: Array(6).fill(bell6) as number[],
        order: { correct: [o], hit: ['BL'], miss: ['MISS'] },
        tag: 'bell',
      })),
      { roles: ['BL'], weights: all(p.odds.commonBell), tag: 'common' },
      { roles: ['CH'], weights: all(p.odds.cherry), tag: 'cherry' },
      { roles: ['CH'], weights: all(p.odds.strongCherry), tag: 'scherry' },
      { roles: ['SU'], weights: all(p.odds.suika), tag: 'suika' },
      { roles: special.map((_, i) => `CE${i}`), weights: all(p.odds.chance), tag: 'chance' },
      { roles: ['SE0', 'SE1'], weights: all(p.odds.strongChance), tag: 'schance' },
      { roles: ['CH'], weights: Array(6).fill(p.middleCherry), tag: 'ccherry' },
      { roles: ['ZB'], weights: all(p.odds.zeroBonus), tag: 'zb' },
    ],
    bb: { bet: p.zb.bet, lottery: [{ roles: ['MISS'], weights: all(p.zb.one) }], endWhenPaidOver: p.zb.endWhenPaidOver },
    priority: 'small-first',
    shapes: {
      // weak and strong cherry differ in the middle of the right reel, the middle row of the left one is for ccherry
      cherry: [notMiddle, { cells: [[2, 1, ['RP']]], score: 400 }],
      scherry: [notMiddle, { cells: [[2, 1, special]], score: 400 }],
      ccherry: [{ cells: notMiddle.cells, score: 900 }],
      common: [{ cells: diagonal, score: 400 }],
      bell: [{ cells: diagonal, score: -400 }],
      chance: [{ cells: [[0, 1, ['RP']], [1, 1, ['RP']], [2, 1, special]], score: 300 }],
    },
    at: p.at,
  };
}
