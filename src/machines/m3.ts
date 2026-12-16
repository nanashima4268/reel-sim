import { ORDERS } from '../engine/control.ts';
import type { ArtSpec, LotteryEntry, MachineSpec, ShapeSpec } from '../engine/types.ts';

/**
 * Machine #3 drafts (makeM3): 5号機-style bonus + ART machine, center line only. Stop-order bells, and a
 * high-replay RT entered by a promotion replay and left by a demotion replay.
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
// replay and bell are at most 5 apart on every reel: both line up from any press
const LEFT = 'RP BL CH 7 RP BL SU BR RP BL SU RP BL CH BL RP SU BL 7 RP BL'.split(' ');
const CENTER = 'RP BL SU BL RP 7 BL RP SU BL RP CH BL RP SU BR BL RP SU BL CH'.split(' ');
const RIGHT = 'BL RP SU 7 BL RP BR SU BL RP 7 BL RP SU BR BL RP 7 BL SU RP'.split(' ');

export interface M3Params {
  id: string;
  name: string;
  bellPay: number;
  /** all as 1/x: the six stop-order bells together, and the order-free bell */
  orderBell: number;
  commonBell: number;
  cherry: number[];
  suika: number[];
  chance: number[];
  /** replay per RT state as 1/x; `up` = promotion (low only), `down` = demotion (high only) */
  low: { plain: number; up: number };
  high: { plain: number; down: number };
  /** bonuses as 1/x: alone, and the share won together with cherry / suika / chance */
  bb: number[];
  rb: number[];
  withRole: { cherry: number; suika: number; chance: number };
  bbPaidOver: number;
  art: ArtSpec;
}

const w = (x: number) => (x > 0 ? Math.round(65536 / x) : 0);
const ORDER_NAMES = ORDERS.map((o) => o.map((r) => 'LCR'[r]).join(''));

export function makeM3(p: M3Params): MachineSpec {
  const six = (n: number) => Array(6).fill(n) as number[];
  const rt = (low: number, high: number, held: number) => ({ weights: six(low), rtWeights: { low: six(low), high: six(high), held: six(held) } });
  const plainHeld = Math.ceil((65536 * 10) / 73);
  const small = { cherry: ['CH', p.cherry], suika: ['SU', p.suika], chance: ['ONE', p.chance] } as const;
  const roles: LotteryEntry[] = [];
  for (const [tag, [role, probs]] of Object.entries(small) as ['cherry' | 'suika' | 'chance', readonly [string, number[]]][]) {
    const share = p.withRole[tag];
    const bb = p.bb.map((x) => Math.round((65536 / x) * share));
    const rb = p.rb.map((x) => Math.round((65536 / x) * share));
    roles.push({ roles: [role], weights: probs.map((x, s) => w(x) - bb[s] - rb[s]), tag });
    roles.push({ roles: [role, 'BB'], weights: bb, tag }, { roles: [role, 'RB'], weights: rb, tag });
  }
  const alone = 1 - p.withRole.cherry - p.withRole.suika - p.withRole.chance;
  return {
    id: p.id,
    name: p.name,
    regulation: '5',
    settings: 6,
    bet: 3,
    symbols: SYMBOLS,
    reels: [LEFT, CENTER, RIGHT],
    lines: [[1, 1, 1]],
    roles: [
      { id: 'BB', name: 'BIG', kind: 'BB', pattern: ['7', '7', '7'], pay: 0 },
      { id: 'RB', name: 'REG', kind: 'RB', pattern: ['7', '7', 'BR'], pay: 0 },
      { id: 'RP', name: 'リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'RP'], pay: 0 },
      { id: 'UP', name: '昇格リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'BL'], pay: 0 },
      { id: 'DN', name: '転落リプレイ', kind: 'replay', pattern: ['BL', 'RP', 'RP'], pay: 0 },
      { id: 'BL', name: 'ベル', kind: 'small', pattern: ['BL', 'BL', 'BL'], pay: p.bellPay },
      { id: 'ONE', name: 'チャンス目', kind: 'small', pattern: ['SU', 'BL', 'SU'], pay: 1 },
      { id: 'CH', name: 'チェリー', kind: 'small', pattern: ['CH', null, null], pay: 2 },
      { id: 'SU', name: 'スイカ', kind: 'small', pattern: ['SU', 'SU', 'SU'], pay: 5 },
    ],
    lottery: [
      { roles: ['RP'], ...rt(w(p.low.plain), w(p.high.plain), plainHeld), tag: 'replay' },
      // right-first orders never promote: the right reel alone tells the two replays apart, so it cannot stop first
      ...ORDER_NAMES.slice(0, 4).map((o): LotteryEntry => ({ roles: ['RP', 'UP'], ...rt(Math.round(w(p.low.up) / 4), 0, 0), order: { correct: [o], hit: ['UP'], miss: ['RP'] }, tag: 'replay' })),
      ...['L**', 'C**', 'R**'].map((o): LotteryEntry => ({ roles: ['RP', 'DN'], ...rt(0, Math.round(w(p.high.down) / 3), 0), order: { correct: [o], hit: ['RP'], miss: ['DN'] }, tag: 'replay' })),
      ...ORDER_NAMES.map((o): LotteryEntry => ({ roles: ['BL'], weights: six(Math.round(w(p.orderBell) / 6)), order: { correct: [o], hit: ['BL'], miss: [] }, tag: 'bell' })),
      { roles: ['BL'], weights: six(w(p.commonBell)), tag: 'common' },
      ...roles,
      { roles: ['BB'], weights: p.bb.map((x) => Math.round((65536 / x) * alone)) },
      { roles: ['RB'], weights: p.rb.map((x) => Math.round((65536 / x) * alone)) },
    ],
    bb: { bet: 3, lottery: [{ roles: ['BL'], weights: six(w(1.05)) }], endWhenPaidOver: p.bbPaidOver },
    rb: { bet: 3, lottery: [{ roles: ['BL'], weights: six(w(1.05)) }], maxWins: 8, maxGames: 12 },
    priority: 'small-first',
    avoidFakeLines: true,
    rt: {
      initial: 'low',
      states: [{ id: 'low' }, { id: 'high' }, { id: 'held' }],
      on: [
        { event: 'flag', to: 'held' },
        { event: 'end', to: 'low' },
        { event: 'role', role: 'UP', from: ['low'], to: 'high' },
        { event: 'role', role: 'DN', from: ['high'], to: 'low' },
      ],
    },
    art: p.art,
  };
}

const RARE = { cherry: 'CH', scherry: 'CH', suika: 'SU', ssuika: 'SU', chance: 'ONE' } as const;
export type Rare = keyof typeof RARE;

/** machine #3 since 2026-12-16: three lines, 9-medal bells, role strength read from the shape */
export interface M3FormParams {
  id: string;
  name: string;
  reels: string[][];
  pays: { BL: number; MISS: number; ONE: number; CH: number; SU: number };
  /** probabilities as 1/x: the six stop-order bells together, and the order-free bell */
  orderBell: number;
  commonBell: number;
  rare: Record<Rare, number[]>;
  /** replay as 1/x: the promotion replay in `low`, every replay in `high` */
  up: number;
  highReplay: number;
  /** bonuses as 1/x, and the share of them won together with each rare role */
  bb: number[];
  rb: number[];
  withRare: Record<Rare, number>;
  bbPaidOver: number;
  reach: (string | null)[][];
  art: ArtSpec;
}

/**
 * RT: a bonus ends in `wait`, which only a missed bell leaves (こぼし目); `low` has the promotion replay;
 * `high` is the ART's, left again by a missed bell. A player who takes every role (the simulation test)
 * never misses and so never reaches `high`.
 */
export function makeM3Form(p: M3FormParams): MachineSpec {
  const six = (n: number) => Array(6).fill(n) as number[];
  const floor = Math.ceil((65536 * 10) / 73);
  const up = Math.round(w(p.up) / 3);
  const rt = (v: Record<'wait' | 'low' | 'high' | 'held', number>) => ({ weights: six(v.wait), rtWeights: Object.fromEntries(Object.entries(v).map(([k, n]) => [k, six(n)])) });
  const line = (rows: number[], id: string, score: number): ShapeSpec => ({ cells: rows.map((row, r) => [r, row, [id]]), score });
  const middle = [1, 1, 1];
  const rising = [2, 1, 0];
  const special = ['7', 'BR', 'XX'];
  const corner: ShapeSpec = { cells: [[0, 1, ['CH']]], score: -50 };
  const rare: LotteryEntry[] = [];
  for (const tag of Object.keys(RARE) as Rare[]) {
    const bb = p.bb.map((x) => Math.round((65536 / x) * p.withRare[tag]));
    const rb = p.rb.map((x) => Math.round((65536 / x) * p.withRare[tag]));
    rare.push({ roles: [RARE[tag]], weights: p.rare[tag].map((x, s) => w(x) - bb[s] - rb[s]), tag }, { roles: [RARE[tag], 'BB'], weights: bb, tag }, { roles: [RARE[tag], 'RB'], weights: rb, tag });
  }
  const alone = 1 - Object.values(p.withRare).reduce((a, b) => a + b, 0);
  return {
    id: p.id,
    name: p.name,
    regulation: '5',
    settings: 6,
    bet: 3,
    symbols: [...SYMBOLS, { id: 'XX', name: 'ブランク' }],
    reels: p.reels,
    lines: [middle, rising, [0, 1, 2]],
    roles: [
      { id: 'BB', name: 'BIG', kind: 'BB', pattern: ['7', '7', '7'], pay: 0 },
      { id: 'RB', name: 'REG', kind: 'RB', pattern: ['7', '7', 'BR'], pay: 0 },
      { id: 'RP', name: 'リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'RP'], pay: 0 },
      { id: 'UP', name: '昇格リプレイ', kind: 'replay', pattern: ['RP', 'RP', 'BL'], pay: 0 },
      { id: 'BL', name: 'ベル', kind: 'small', pattern: ['BL', 'BL', 'BL'], pay: p.pays.BL },
      { id: 'MISS', name: '1枚役', kind: 'small', pattern: ['BL', 'BL', 'RP'], pay: p.pays.MISS },
      { id: 'ONE', name: 'チャンス目', kind: 'small', pattern: ['SU', 'BL', 'SU'], pay: p.pays.ONE },
      { id: 'CH', name: 'チェリー', kind: 'small', pattern: ['CH', null, null], pay: p.pays.CH },
      { id: 'SU', name: 'スイカ', kind: 'small', pattern: ['SU', 'SU', 'SU'], pay: p.pays.SU },
    ],
    lottery: [
      { roles: ['RP'], ...rt({ wait: floor, low: floor - 3 * up, high: 0, held: floor }), tag: 'replay' },
      // the ART's own flag: the same replay in every order, with its own control (rising line)
      { roles: ['RP', 'UP'], ...rt({ wait: 0, low: 0, high: w(p.highReplay), held: 0 }), order: { correct: ['***'], hit: ['RP'], miss: ['UP'] }, tag: 'artreplay' },
      // never left-center-right, so that plain play does not promote; the right reel cannot come first (it alone tells the two apart)
      ...['LRC', 'CLR', 'CRL'].map((o): LotteryEntry => ({ roles: ['RP', 'UP'], ...rt({ wait: 0, low: up, high: 0, held: 0 }), order: { correct: [o], hit: ['UP'], miss: ['RP'] }, tag: 'up' })),
      ...ORDER_NAMES.map((o): LotteryEntry => ({ roles: ['BL', 'MISS'], weights: six(Math.round(w(p.orderBell) / 6)), order: { correct: [o], hit: ['BL'], miss: ['MISS'] }, tag: 'bell' })),
      { roles: ['BL'], weights: six(w(p.commonBell)), tag: 'common' },
      ...rare,
      { roles: ['BB'], weights: p.bb.map((x) => Math.round((65536 / x) * alone)) },
      { roles: ['RB'], weights: p.rb.map((x) => Math.round((65536 / x) * alone)) },
    ],
    bb: { bet: 3, lottery: [{ roles: ['BL'], weights: six(w(1.02)) }], endWhenPaidOver: p.bbPaidOver },
    rb: { bet: 3, lottery: [{ roles: ['BL'], weights: six(w(1.02)) }], maxWins: 8, maxGames: 12 },
    priority: 'small-first',
    avoidFakeLines: true,
    // scores stay under the 100 of a bonus, so that no shape costs a held bonus its line
    shapes: {
      // weak and strong cherry differ in the middle of the right reel, watermelons by the line they take
      cherry: [corner, { cells: [[2, 1, special]], score: -30 }],
      scherry: [corner, { cells: [[2, 1, special]], score: 40 }],
      replay: [line(rising, 'RP', -40)],
      artreplay: [line(rising, 'RP', 40)],
      common: [line(middle, 'BL', 40)],
      bell: [line(middle, 'BL', -40)],
      suika: [line(middle, 'SU', 40)],
      ssuika: [line(middle, 'SU', -40)],
    },
    reach: p.reach,
    rt: {
      initial: 'wait',
      states: [{ id: 'wait' }, { id: 'low' }, { id: 'high' }, { id: 'held' }],
      on: [
        { event: 'flag', to: 'held' },
        { event: 'end', to: 'wait' },
        { event: 'role', role: 'MISS', from: ['wait', 'high'], to: 'low' },
        { event: 'role', role: 'UP', from: ['low'], to: 'high' },
      ],
    },
    art: p.art,
  };
}
