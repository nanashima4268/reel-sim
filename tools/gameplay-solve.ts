/**
 * Solves the options of the gameplay review (docs/gameplay/PLAN.md P3, P4) and writes
 * src/machines/review-options.ts.
 *   node tools/gameplay-solve.ts [m1|m2-r3]   (that part only: the other #2 options keep their solved numbers)
 * #1: bonus odds are chosen, the plum is solved for the simulation-test rate.
 * #2: the CZ/AT layer runs on a fast model (pay per entry averaged over every press, left reel first),
 *     the AT strength is fixed and rises a little with the setting, the CZ odds are solved for the rate. tools/gameplay-options.ts checks the result
 *     with the real engine.
 */
import { writeFileSync } from 'node:fs';
import { AtController } from '../src/engine/at.ts';
import { newStopState, ORDERS, pushStop } from '../src/engine/control.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import type { M1Params } from '../src/machines/m1.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { type M2Params, makeM2, per } from '../src/machines/m2.ts';
import { M2_REVIEW } from '../src/machines/review-options.ts';

// ---------- machine #1
/** medals in and out of one BIG and one REG (measured: tools/gameplay.ts) */
const BIG = { in: 34.7, out: 254.8 };
const REG = { in: 12.2, out: 90 };
const REACH = [['7', '7', null], ['7', 'BR', null], ['BR', '7', null], ['BR', 'BR', null]];
const RATE1 = [0.97, 0.986, 1.004, 1.02, 1.034, 1.046];
function option1(id: string, name: string, o: { big: number[]; reg: number[]; bigCherry: number[]; regCherry: number[]; suika: number; bell: number }): M1Params {
  const single = (all: number[], ch: number[]) => all.map((x, i) => Math.round((1 / (1 / x - 1 / ch[i])) * 10) / 10);
  const p = M1_PARAMS;
  const plum = RATE1.map((rate, s) => {
    const [b, r] = [1 / o.big[s], 1 / o.reg[s]];
    const inn = 3 * (1 - 1 / p.replay) + b * BIG.in + r * REG.in;
    const rest = p.pays.CH * (1 / p.cherry[s] + 1 / o.bigCherry[s] + 1 / o.regCherry[s]) + p.pays.SU / o.suika + p.pays.BL / o.bell + b * BIG.out + r * REG.out;
    return Math.round((p.pays.PL / (rate * inn - rest)) * 1000) / 1000;
  });
  plum.forEach((x, i) => i && x > plum[i - 1] && console.warn(id, `plum is rarer on setting ${i + 1}`));
  return { ...p, id, name, bbSingle: single(o.big, o.bigCherry), bbCherry: o.bigCherry, rbSingle: single(o.reg, o.regCherry), rbCherry: o.regCherry, plum, suika: o.suika, bell: o.bell, reach: REACH };
}
const big = [286, 282, 278, 273, 269, 265];
const reg = [440, 405, 367, 330, 300, 279];
const bigCherry = [1250, 1230, 1210, 1180, 1160, 1140];
const regCherry = [1350, 1250, 1130, 1010, 900, 810];
const m1 = [
  option1('m1-a', '1号機 見直し案A（シンプル）', { big, reg, bigCherry, regCherry, suika: 400, bell: 1200 }),
  option1('m1-b', '1号機 見直し案B（目押し）', { big, reg, bigCherry, regCherry, suika: 90, bell: 600 }),
];
for (const p of m1) console.log(p.id, 'plum', p.plum.join(' '));

// ---------- machine #2
const RATE2 = [0.977, 0.989, 1.01, 1.05, 1.09, 1.125];
const lin = (a: number, b: number) => [0, 1, 2, 3, 4, 5].map((i) => a + ((b - a) * i) / 5);
type Tail = 'continue' | 'add';
interface Shape {
  id: string;
  name: string;
  commonBell: number;
  tail: Tail;
  /** continuation, or the scale of the adding chances ('add'), setting 1..6 */
  strength: number[];
  /** 'continue' shape: scale of the adding chances; 'add' shape: the fixed continuation */
  fixed: number[];
  setGames: number;
  big: boolean;
}
const SHAPES: Shape[] = [
  { id: 'm2-r1', name: '2号機 見直し案1（当たりやすい）', commonBell: 11.6, tail: 'continue', strength: lin(0.648, 0.684), fixed: lin(1, 1), setGames: 40, big: false },
  { id: 'm2-r2', name: '2号機 見直し案2（継続で伸ばす）', commonBell: 16, tail: 'continue', strength: lin(0.704, 0.722), fixed: lin(1, 1), setGames: 50, big: false },
  { id: 'm2-r3', name: '2号機 見直し案3（上乗せで伸ばす）', commonBell: 16, tail: 'add', strength: lin(2.1, 1.8), fixed: lin(0.52, 0.54), setGames: 50, big: true },
];

function params(sh: Shape, cz: number[], tail: number[]): M2Params {
  const scale = (p: number[], k: number[]) => per(p.map((x, i) => Math.min(1, x * k[i])));
  const odds = (c: Record<string, number>, at: Record<string, number>) =>
    Object.fromEntries(Object.keys(c).map((t) => [t, { cz: scale(Array(6).fill(c[t]), cz), ...(at[t] && { at: scale(lin(at[t], at[t] * 1.3), cz) }) }]));
  const addK = sh.tail === 'add' ? tail : sh.fixed;
  const table = (small: [number, number][], large: [number, number][]) => (sh.big ? large : small);
  return {
    ...M2,
    id: sh.id,
    name: sh.name,
    commonBell: sh.commonBell,
    leftMiss: true,
    at: {
      ...M2.at,
      leftFirst: true,
      normal: odds({ cherry: 0.05, suika: 0.09, chance: 0.22, scherry: 0.45 }, { scherry: 0.08 }),
      high: {
        up: { cherry: per(lin(0.25, 0.3)), suika: per(lin(0.35, 0.42)), chance: per(lin(0.5, 0.5)) },
        games: [[20, 50], [30, 30], [50, 20]],
        start: per(lin(0.3, 0.4)),
        normal: odds({ cherry: 0.18, suika: 0.28, chance: 0.5, scherry: 0.75 }, { scherry: 0.2, chance: 0.04 }),
      },
      cz: {
        games: 10,
        success: {
          replay: per(lin(0.07, 0.076)),
          bell: per(lin(0.05, 0.054)),
          common: per(lin(0.05, 0.054)),
          cherry: per(lin(0.5, 0.54)),
          suika: per(lin(0.6, 0.64)),
          chance: per(lin(0.75, 0.8)),
          scherry: per(lin(1, 1)),
        },
      },
      at: {
        setGames: sh.setGames,
        continue: per(sh.tail === 'continue' ? tail : sh.fixed),
        add: {
          cherry: { chance: scale(lin(0.1, 0.12), addK), table: table([[10, 60], [20, 30], [50, 10]], [[10, 45], [30, 35], [50, 15], [100, 5]]) },
          scherry: { chance: scale(lin(0.35, 0.4), addK), table: table([[20, 40], [50, 40], [100, 20]], [[50, 45], [100, 35], [200, 20]]) },
          suika: { chance: scale(lin(0.14, 0.16), addK), table: table([[10, 50], [20, 35], [50, 15]], [[10, 40], [30, 35], [50, 17], [100, 8]]) },
          chance: { chance: scale(lin(0.17, 0.2), addK), table: table([[10, 50], [30, 40], [50, 10]], [[30, 50], [50, 30], [100, 20]]) },
        },
      },
    },
  };
}

/** the AT layer on average pays: no reels, so about 100 times faster */
function fast(cm: CompiledMachine, pays: { base: number[]; nav: number[] }, s: number, games: number) {
  const at = new AtController(cm, s, new Rng(11 + s));
  const rng = new Rng(21 + s);
  const cum = cm.normal.cumulative[s];
  const rp = cm.spec.lottery.findIndex((e) => e.tag === 'replay');
  let inn = 0, out = 0, hits = 0, normal = 0, free = false, loss = 0, lossG = 0;
  for (let g = 0; g < games; g++) {
    const v = rng.u16();
    let e = -1;
    for (let i = 0; i < cum.length; i++) if (v < cum[i]) { e = i; break; }
    const inAt = at.state === 'at';
    if (at.state === 'normal' || at.state === 'pre') normal++;
    const pay = e < 0 ? 0 : inAt ? pays.nav[e] : pays.base[e];
    const bet = free ? 0 : 3;
    free = e === rp;
    inn += bet; out += pay;
    if (!inAt) { loss += bet - pay; lossG++; }
    for (const x of at.after({ mode: 'normal', bet, pay, flag: 0, drawn: 0, completed: 0, entry: e, order: 0 })) if (x.type === 'atStart') hits++;
  }
  return { rate: out / inn, hit: normal / hits, per50: (50 * lossG) / loss };
}
function pays(cm: CompiledMachine) {
  const n = cm.reels.n;
  const mean = (e: number, order: readonly number[]) => {
    const c = cm.caseFor(cm.normal, e, cm.bbMask, cm.bonusMask);
    let t = 0;
    for (let i = 0; i < n ** 3; i++) {
      const press = [i % n, Math.floor(i / n) % n, Math.floor(i / n / n)];
      const st = newStopState();
      for (const r of order) pushStop(st, r, cm.control.decide(c, st, r, press[r]));
      t += cm.payOf(cm.reels.completed(st.pos) & ~cm.bonusMask);
    }
    return t / n ** 3;
  };
  const es = cm.spec.lottery.map((_, e) => e);
  return { base: es.map((e) => mean(e, ORDERS[0])), nav: es.map((e) => mean(e, ORDERS[cm.correctOrders(cm.normal, e)?.[0] ?? 0])) };
}
const G = 24_000_000;
const m2 = SHAPES.map((sh, i) => {
  if (process.argv[2] && process.argv[2] !== sh.id) return M2_REVIEW[i];
  const build = (cz: number[]) => new CompiledMachine(makeM2(params(sh, cz, sh.strength)));
  const pay = pays(build(lin(1, 1)));
  const cz = RATE2.map((want, s) => {
    const f = (x: number) => fast(build(Array(6).fill(x)), pay, s, G);
    // secant steps with the same random streams
    let [x0, x1] = [0.75, 0.95];
    let [y0, y1] = [f(x0).rate, f(x1).rate];
    for (let k = 0; k < 2; k++) {
      const x2 = Math.min(1.6, Math.max(0.3, x1 + ((want - y1) * (x1 - x0)) / (y1 - y0)));
      [x0, y0, x1, y1] = [x1, y1, x2, f(x2).rate];
    }
    const r = f(x1);
    console.log(sh.id, `設定${s + 1} cz×${x1.toFixed(3)} → 初当たり1/${r.hit.toFixed(0)} 割${(r.rate * 100).toFixed(1)}% 50枚${r.per50.toFixed(1)}G`);
    return Math.round(x1 * 1000) / 1000;
  });
  return params(sh, cz, sh.strength);
});
const js = (x: unknown) => JSON.stringify(x, null, 2);
writeFileSync(
  'src/machines/review-options.ts',
  `import type { M1Params } from './m1.ts';\nimport type { M2Params } from './m2.ts';\n\n/** Options of the gameplay review (docs/gameplay/PLAN.md). Generated by tools/gameplay-solve.ts; not playable yet. */\nexport const M1_REVIEW: M1Params[] = ${js(m1)};\n\nexport const M2_REVIEW: M2Params[] = ${js(m2)};\n`,
);
