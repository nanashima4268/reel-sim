/**
 * Gameplay review measurements for machines #1 and #2 (docs/specs/machines.md). Changes nothing.
 *   node tools/gameplay.ts [games per setting, default 1000000]
 */
import { AtController, playAt } from '../src/engine/at.ts';
import { type ControlCase, newStopState, ORDERS, pushStop } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M2 } from '../src/machines/m2-final.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { run } from './parallel.ts';

const N = Number(process.argv[2] ?? 1_000_000);
const pct = (x: number, d = 1) => `${(x * 100).toFixed(d)}%`;
export const quant = (xs: number[], q: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * q))];

/** every press of every order for one control case */
function each(cm: CompiledMachine, c: ControlCase, f: (stops: number[], press: number[], order: readonly number[], oi: number) => void) {
  const n = cm.reels.n;
  ORDERS.forEach((order, oi) => {
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++)
        for (let d = 0; d < n; d++) {
          const st = newStopState();
          const press = [a, b, d];
          for (const r of order) pushStop(st, r, cm.control.decide(c, st, r, press[r]));
          f([st.pos[0], st.pos[1], st.pos[2]], press, order, oi);
        }
  });
}

/** 解釈基準 (1)ロ(ニ): a win or replay and a bonus shown together; (1)イ(ト): a role in reach of the last reel but not shown */
export function controlRules(cm: CompiledMachine) {
  const spec = cm.spec;
  const name = (m: number) => spec.roles.filter((_, i) => m & (1 << i)).map((r) => r.name).join('+') || 'ハズレ';
  const held = [0, cm.bbMask, cm.rbMask].filter((h, i) => i === 0 || h);
  for (const h of held)
    for (const e of [-1, ...spec.lottery.keys()]) {
      const c = cm.caseFor(cm.normal, e, h, h ? cm.bonusMask : 0);
      let both = 0;
      let passed = 0;
      let total = 0;
      each(cm, c, (stops, press, order, oi) => {
        const done = cm.reels.completed(stops);
        total++;
        if (done & cm.bonusMask && done & ~cm.bonusMask) both++;
        if (!done) {
          const last = order[2];
          for (let sl = 0; sl <= 4; sl++) {
            const s = [...stops];
            s[last] = (press[last] - sl + cm.reels.n) % cm.reels.n;
            const would = cm.reels.completed(s);
            if (would && (would & ~c.allowed[oi]) === 0) {
              passed++;
              break;
            }
          }
        }
      });
      if (both || passed) console.log(`  ${h ? `${name(h)}成立中に` : ''}${name(e >= 0 ? cm.normal.masks[e] : 0)}: 同時表示 ${pct(both / total, 2)} / 引き込めるのに揃えない ${pct(passed / total, 2)}`);
    }
}

/** best presses (left to right) to line up a held bonus, and the best left press for cherries, then for watermelons */
function aims(cm: CompiledMachine) {
  const n = cm.reels.n;
  const line = (mask: number) => {
    const c = cm.plain(mask);
    for (let a = 0; a < n; a++)
      for (let b = 0; b < n; b++)
        for (let d = 0; d < n; d++) {
          const st = newStopState();
          [a, b, d].forEach((p, r) => pushStop(st, r, cm.control.decide(c, st, r, p)));
          if (cm.reels.completed(st.pos) & mask) return [a, b, d];
        }
    return [0, 0, 0];
  };
  const small = cm.spec.lottery.map((_, i) => i).filter((i) => cm.normal.masks[i] && !(cm.normal.masks[i] & cm.bonusMask));
  let best = [0, 0, 0];
  let bv = -1;
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++)
      for (let d = 0; d < n; d++) {
        let v = 0;
        for (const i of small) {
          const c = cm.caseFor(cm.normal, i);
          const st = newStopState();
          [a, b, d].forEach((p, r) => pushStop(st, r, cm.control.decide(c, st, r, p)));
          v += cm.payOf(cm.reels.completed(st.pos)) * cm.spec.lottery[i].weights[0];
        }
        if (v > bv) [bv, best] = [v, [a, b, d]];
      }
  let cherry = 0;
  let cv = -1;
  const chi = cm.spec.lottery.findIndex((e) => e.roles.length === 1 && e.roles[0] === 'CH');
  for (let a = 0; a < n; a++) {
    let v = 0;
    for (let k = 0; k < n; k++) {
      const st = newStopState();
      [a, k, (k * 8) % n].forEach((p, r) => pushStop(st, r, cm.control.decide(cm.caseFor(cm.normal, chi), st, r, p)));
      if (cm.reels.completed(st.pos)) v++;
    }
    const su = cm.spec.lottery.findIndex((e) => e.roles.length === 1 && e.roles[0] === 'SU');
    for (let k = 0; su >= 0 && k < n ** 2; k += 3) {
      const st = newStopState();
      [a, k % n, Math.floor(k / n)].forEach((p, r) => pushStop(st, r, cm.control.decide(cm.caseFor(cm.normal, su), st, r, p)));
      if (cm.reels.completed(st.pos)) v += 1e-3;
    }
    if (v > cv) [cv, cherry] = [v, a];
  }
  return { bb: line(cm.bbMask), rb: line(cm.rbMask), small: best, cherry };
}

/** 4 ways to play #1. After the lamp every player but `random` aims the bonus. */
export type Skill = 'random' | 'lamp' | 'cherry' | 'full';

export function normalMachine(cm: CompiledMachine, setting: number, skill: Skill, games: number) {
  const aim = aims(cm);
  const m = new Machine(cm, setting, new Rng(77 + setting));
  const p = new Rng(9 + setting);
  const n = cm.reels.n;
  let inn = 0, out = 0, nin = 0, nout = 0, ng = 0, hg = 0, bonuses = 0;
  const net: Record<string, number[]> = { BB: [], RB: [] };
  const len: Record<string, number[]> = { BB: [], RB: [] };
  let run = 0, runG = 0, runMode = '';
  const days: number[] = [];
  let day = 0;
  let free = 0, freeGames = 0;
  for (let g = 0; g < games; g++) {
    const known = m.held;
    const b = m.begin();
    let press = [p.int(n), p.int(n), p.int(n)];
    if (b.mode === 'normal' && skill !== 'random') {
      if (known) press = known & cm.bbMask ? aim.bb : aim.rb;
      else if (skill === 'cherry') press[0] = aim.cherry;
      else if (skill === 'full') press = aim.small;
    }
    press.forEach((x, r) => m.stopReel(r, x));
    const r = m.finish();
    inn += r.bet; out += r.pay; day += r.pay - r.bet;
    if (b.mode === 'normal') {
      ng++;
      if (known) hg++;
      else { nin += r.bet; nout += r.pay; freeGames++; free += r.bet - r.pay; }
      if (m.mode !== 'normal') { bonuses++; run = 0; runG = 0; runMode = m.mode; }
    } else {
      run += r.pay - r.bet; runG++;
      if (m.mode === 'normal') { net[runMode].push(run); len[runMode].push(runG); }
    }
    if ((g + 1) % 8000 === 0) { days.push(day); day = 0; }
  }
  const avg = (x: number[]) => x.reduce((a, b) => a + b, 0) / x.length;
  return { rate: out / inn, per50: 50 / (free / freeGames), bonus: ng / bonuses, wait: hg / bonuses, bb: avg(net.BB), rb: avg(net.RB), bbG: avg(len.BB), rbG: avg(len.RB), days };
}

/** `style` nav: follows the navigation, left first without it; center: center reel first without it */
export function atMachine(cm: CompiledMachine, setting: number, games: number, style: 'nav' | 'center' = 'nav') {
  const m = new Machine(cm, setting, new Rng(501 + setting));
  const at = new AtController(cm, setting, new Rng(901 + setting));
  const p = new Rng(33);
  let inn = 0, out = 0, free = 0, freeG = 0, since = 0, run = 0, day = 0, cz = 0, win = 0, hits = 0, ng = 0;
  const nets: number[] = [], waits: number[] = [], days: number[] = [];
  for (let g = 0; g < games; g++) {
    const before = at.state;
    let played: { result: ReturnType<Machine['finish']>; events: ReturnType<AtController['after']> };
    if (style === 'nav') played = playAt(m, at, 'nav', p);
    else {
      const b = m.begin();
      const nav = at.nav(b.entry, b.mode);
      for (const r of ORDERS[nav ? nav[0] : 2]) m.stopReel(r, p.int(cm.reels.n));
      const result = m.finish();
      played = { result, events: at.after(result) };
    }
    const { result: r, events } = played;
    const d = r.pay - r.bet;
    inn += r.bet; out += r.pay; day += d;
    if (before === 'at') run += d;
    else { free -= d; freeG++; since++; if (before !== 'cz') ng++; }
    for (const e of events) {
      if (e.type === 'czStart') cz++;
      if (e.type === 'czEnd' && e.success) win++;
      if (e.type === 'atStart') { hits++; waits.push(since); since = 0; run = 0; }
      if (e.type === 'atEnd') nets.push(run);
    }
    if ((g + 1) % 8000 === 0) { days.push(day); day = 0; }
  }
  return { rate: out / inn, per50: 50 / (free / freeG), hit: ng / hits, cz: ng / cz, czWin: win / cz, nets, waits, days };
}

/** the AT layer on average pays: no reels, so about 100 times faster */
export function fastAt(cm: CompiledMachine, pays: { base: number[]; nav: number[] }, s: number, games: number) {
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

const dayLine = (d: number[]) => {
  const mean = d.reduce((a, b) => a + b, 0) / d.length;
  const sd = Math.sqrt(d.reduce((a, b) => a + (b - mean) ** 2, 0) / d.length);
  return `1日8,000G: 平均${mean.toFixed(0)} 標準偏差${sd.toFixed(0)} 下位10%${quant(d, 0.1)} 中央${quant(d, 0.5)} 上位10%${quant(d, 0.9)} 勝ち${pct(d.filter((x) => x > 0).length / d.length, 0)}`;
};

if (import.meta.main) {
  const m1: MachineSpec = makeM1(M1_PARAMS);
  const m2: MachineSpec = makeM2Form(M2);
  const c1 = new CompiledMachine(m1);
  const c2 = new CompiledMachine(m2);
  console.log('== 1号機 制御と解釈基準'); controlRules(c1);
  console.log('== 2号機 制御と解釈基準'); controlRules(c2);
  const silent = 1 - m2.lottery.reduce((a, e) => a + e.weights[0], 0) / 65536;
  console.log(`2号機 何も成立しない割合 ${pct(silent)}`);
  console.log('== 1号機 打ち方別');
  const jobs1 = [0, 3, 5].flatMap((s) => (['random', 'lamp', 'cherry', 'full'] as Skill[]).map((k) => ({ s, k, r: run('normalMachine', m1, s, k, N) })));
  const jobs2 = [0, 1, 2, 3, 4, 5].map((s) => run('atMachine', m2, s, N * 3));
  for (const { s, k, r: job } of jobs1) {
    const r = await job;
    console.log(`設定${s + 1} ${k.padEnd(6)} 割${pct(r.rate)} 50枚${r.per50.toFixed(1)}G 合算1/${r.bonus.toFixed(0)} 成立後${r.wait.toFixed(1)}G BIG+${r.bb.toFixed(0)}(${r.bbG.toFixed(1)}G) REG+${r.rb.toFixed(0)}(${r.rbG.toFixed(1)}G)`);
    if (k === 'cherry') console.log(`   ${dayLine(r.days)}`);
  }
  console.log('== 2号機 ナビに従う');
  for (let s = 0; s < 6; s++) {
    const r = await jobs2[s];
    console.log(`設定${s + 1} 割${pct(r.rate)} 50枚${r.per50.toFixed(1)}G 初当たり1/${r.hit.toFixed(0)} CZ1/${r.cz.toFixed(0)} 成功${pct(r.czWin, 0)} 獲得 平均${(r.nets.reduce((a, b) => a + b, 0) / r.nets.length).toFixed(0)} 中央${quant(r.nets, 0.5)} 上位10%${quant(r.nets, 0.9)} 上位1%${quant(r.nets, 0.99)} 1000枚以上${pct(r.nets.filter((x) => x >= 1000).length / r.nets.length)}`);
    console.log(`   間隔 250G以内${pct(r.waits.filter((x) => x <= 250).length / r.waits.length, 0)} 500G以内${pct(r.waits.filter((x) => x <= 500).length / r.waits.length, 0)} 中央${quant(r.waits, 0.5)} / ${dayLine(r.days)}`);
  }
}
