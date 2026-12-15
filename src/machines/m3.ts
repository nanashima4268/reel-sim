import { ORDERS } from '../engine/control.ts';
import type { ArtSpec, LotteryEntry, MachineSpec } from '../engine/types.ts';

/**
 * Machine #3 (draft): 5号機-style bonus + ART machine, center line only. Stop-order bells, and a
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
