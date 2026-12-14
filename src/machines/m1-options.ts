import { M1_DRAFT, type M1Params } from './m1.ts';

/** split a total bonus probability 1/total into a single part and a cherry-overlap part 1/cherry */
const split = (total: number[], cherry: number[]) => ({
  single: total.map((t, i) => Math.round(1 / (1 / t - 1 / cherry[i]))),
  cherry,
});

interface OptionDef {
  key: 'A' | 'B' | 'C';
  title: string;
  summary: string;
  bb: number[];
  bbCherry: number[];
  rb: number[];
  rbCherry: number[];
  target: number[];
}

export const OPTION_DEFS: OptionDef[] = [
  {
    key: 'A',
    title: '標準バランス',
    summary: 'BIG と REG の両方に設定差。最も一般的な形',
    bb: [290, 282, 274, 266, 260, 255],
    bbCherry: [1300, 1280, 1260, 1240, 1220, 1200],
    rb: [420, 390, 360, 330, 305, 285],
    rbCherry: [1300, 1200, 1100, 1000, 920, 860],
    target: [0.97, 0.985, 1.005, 1.03, 1.05, 1.07],
  },
  {
    key: 'B',
    title: '判別しやすい',
    summary: 'BIG はほぼ設定差なし。REG と「チェリー＋REG」に設定差を集中',
    bb: [278, 278, 276, 274, 272, 270],
    bbCherry: [1250, 1250, 1250, 1250, 1250, 1250],
    rb: [480, 420, 370, 325, 290, 260],
    rbCherry: [2400, 1800, 1400, 1100, 900, 760],
    target: [0.97, 0.98, 1.0, 1.025, 1.045, 1.065],
  },
  {
    key: 'C',
    title: '安定（高ベース）',
    summary: 'ボーナスを軽めにし、通常時の小役で支える。波が穏やかで試験に通りやすい',
    bb: [310, 304, 298, 294, 290, 285],
    bbCherry: [1400, 1380, 1360, 1340, 1320, 1300],
    rb: [450, 420, 395, 370, 350, 330],
    rbCherry: [1500, 1400, 1300, 1200, 1120, 1050],
    target: [0.975, 0.985, 1.0, 1.02, 1.035, 1.05],
  },
];

export function optionParams(def: OptionDef, plum: number[]): M1Params {
  const bb = split(def.bb, def.bbCherry);
  const rb = split(def.rb, def.rbCherry);
  return {
    ...M1_DRAFT,
    id: `m1-${def.key}`,
    name: `1号機 案${def.key}（${def.title}）`,
    bbSingle: bb.single,
    bbCherry: bb.cherry,
    rbSingle: rb.single,
    rbCherry: rb.cherry,
    plum,
  };
}
