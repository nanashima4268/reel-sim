import { type ControlCase, newStopState, ORDERS, pushStop } from './control.ts';
import { CompiledMachine, Machine, type Player } from './machine.ts';
import type { RegulationProfile } from './regulation.ts';
import { Rng } from './rng.ts';
import type { MachineSpec } from './types.ts';

export interface StaticCheck {
  name: string;
  ok: boolean;
  detail: string;
}

/** Checks that need no simulation: counts, limits, combination counts. */
export function staticChecks(spec: MachineSpec, reg: RegulationProfile): StaticCheck[] {
  const cm = new CompiledMachine(spec);
  const r = cm.reels;
  const total = r.n ** r.reelCount;
  const out: StaticCheck[] = [];
  const add = (name: string, ok: boolean, detail: string) => out.push({ name, ok, detail });

  add('BET', spec.bet <= reg.maxBet && spec.bb.bet <= reg.maxBet && (spec.rb?.bet ?? 0) <= reg.maxBet, `通常${spec.bet} / ボーナス中${spec.bb.bet}`);
  const maxPay = Math.max(...spec.roles.map((x) => x.pay));
  add('1回の払い出し', maxPay <= reg.maxPayPerWin, `最大${maxPay}枚`);
  add('リールのコマ数', r.n <= reg.maxSymbolsPerReel, `${r.n}コマ`);
  add('図柄の種類', spec.symbols.length <= reg.maxSymbolKinds, `${spec.symbols.length}種類`);
  add('設定数', spec.settings <= reg.maxSettings, `${spec.settings}段階`);
  const rp = spec.lottery.filter((e) => e.roles.some((id) => spec.roles.find((x) => x.id === id)?.kind === 'replay'));
  for (const rt of spec.rt ? spec.rt.states.map((x) => x.id) : [undefined]) {
    for (let s = 0; s < spec.settings; s++) {
      const p = rp.reduce((a, e) => a + (rt !== undefined && e.rtWeights?.[rt] ? e.rtWeights[rt][s] : e.weights[s]), 0) / 65536;
      const where = rt !== undefined ? `${rt} ` : '';
      add(`リプレイ確率 ${where}設定${s + 1}`, p >= reg.minReplayProb, `1/${(1 / p).toFixed(3)}（1/${(1 / reg.minReplayProb).toFixed(3)}以上）`);
    }
  }
  if (spec.rt) {
    // (e) timers may only follow (c) bonus end or (d) a specific display
    const ids = new Set(spec.rt.states.map((x) => x.id));
    const bad = spec.rt.on.filter((t) => !ids.has(t.to) || (t.event === 'role' && !t.role)).length +
      spec.rt.states.filter((x) => x.games !== undefined && (!x.next || !ids.has(x.next))).length;
    const timed = new Set(spec.rt.states.filter((x) => x.games !== undefined).map((x) => x.id));
    const viaAB = spec.rt.on.filter((t) => timed.has(t.to) && (t.event === 'flag' || t.event === 'display')).length;
    add('RTの移行条件', bad === 0 && viaAB === 0, bad || viaAB ? `不正な移行 ${bad + viaAB}件` : `${spec.rt.states.length}状態・${spec.rt.on.length}条件`);
  }
  if (spec.bb.endWhenPaidOver !== undefined) add('BIGの終了枚数', spec.bb.endWhenPaidOver <= reg.bbMaxPaidOver, `${spec.bb.endWhenPaidOver}枚超で終了`);

  let win = 0;
  for (const role of spec.roles) {
    const c = r.combinationCount(role.id);
    if (role.kind === 'small') win += c;
    if (role.kind === 'replay') add('リプレイの組合せ数', c > total * reg.replayComboMin, `${c} / ${total}（${Math.floor(total * reg.replayComboMin) + 1}以上）`);
    if (role.kind === 'BB') add('BIGの組合せ数', c <= total * reg.bbComboMax, `${c} / ${total}（${Math.floor(total * reg.bbComboMax)}以下）`);
    if (role.kind === 'RB') add('REGの組合せ数', c <= total * reg.rbComboMax, `${c} / ${total}（${Math.floor(total * reg.rbComboMax)}以下）`);
  }
  add('入賞の組合せ数', win > total * reg.winComboMin && win <= total * reg.winComboMax, `${win} / ${total}（${((win / total) * 100).toFixed(1)}%）`);
  return out;
}

export interface ControlReport {
  scenarios: number;
  violations: number;
  /** results showing a bonus together with a win or replay (解釈基準 (1)ロ(ニ)): must be 0 */
  together: number;
  /**
   * per flag: capture rate of the aimed roles under random presses. Order-dependent flags get one
   * row for the correct orders and one for the wrong orders (`order`).
   */
  capture: { label: string; order?: 'correct' | 'wrong'; rate: number; mustCapture: boolean }[];
}

/**
 * Exhaustive control check: every flag x every stop order x every press position.
 * mustCapture flags (replay, high-frequency roles, in-bonus roles, correct-order hits) should be 100%.
 */
export function controlCheck(spec: MachineSpec, mustCaptureIds: string[] = ['PL']): ControlReport {
  const cm = new CompiledMachine(spec);
  const ctl = cm.control;
  const n = cm.reels.n;
  const label = (mask: number) =>
    [...new Set(spec.roles.filter((_, i) => mask & (1 << i)).map((x) => x.name))].join('+') || 'ハズレ';
  // roles of one name are variants of one shape: any of them counts as that role
  const variants = (mask: number) => [...new Map(spec.roles.flatMap((r, i) => (mask & (1 << i) ? [[r.name, spec.roles.reduce((a, x, k) => (x.name === r.name ? a | (1 << k) : a), 0) & mask] as const] : []))).values()];
  const mustIds = cm.reels.mask(mustCaptureIds.filter((id) => cm.reels.roleIndex.has(id)));
  const cases = new Map<string, { c: ControlCase; must: boolean; label: string }>();
  const add = (c: ControlCase, must: boolean, mask: number) => {
    const prev = cases.get(c.key);
    cases.set(c.key, { c, must: (prev?.must ?? false) || must, label: label(mask) });
  };
  spec.lottery.forEach((e, i) => {
    const mask = cm.normal.masks[i];
    const smallOnly = mask & ~cm.bonusMask;
    const must = (mask & cm.replayMask) !== 0 || (mask !== 0 && (mask & ~mustIds) === 0) || e.order !== undefined;
    add(cm.caseFor(cm.normal, i), must, mask);
    // the same small-role flag while a bonus is held (a new bonus is dropped)
    for (const held of [cm.bbMask, cm.rbMask]) add(cm.caseFor(cm.normal, i, held, cm.bonusMask), false, smallOnly | held);
  });
  add(cm.plain(0), false, 0);
  for (const held of [cm.bbMask, cm.rbMask]) add(cm.plain(held), false, held);
  for (const lot of [cm.bbLot, cm.rbLot]) lot.masks.forEach((mask, i) => add(cm.caseFor(lot, i), true, mask));

  const before = ctl.violations;
  let scenarios = 0;
  let together = 0;
  const capture: ControlReport['capture'] = [];
  for (const { c, must, label: name } of cases.values()) {
    const got = [0, 0];
    const cnt = [0, 0];
    ORDERS.forEach((order, oi) => {
      const target = c.target[oi];
      const aimed = variants(target);
      const kind = c.correct && !c.correct[oi] ? 1 : 0;
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++)
          for (let d = 0; d < n; d++) {
            const st = newStopState();
            const press = [a, b, d];
            for (const r of order) pushStop(st, r, ctl.decide(c, st, r, press[r]));
            const done = cm.reels.completed(st.pos);
            if (done & cm.bonusMask && done & ~cm.bonusMask) together++;
            if (target && aimed.every((v) => done & v)) got[kind]++;
            if (target) cnt[kind]++;
            scenarios++;
          }
    });
    if (cnt[0]) capture.push({ label: name, order: c.ordered ? 'correct' : undefined, rate: got[0] / cnt[0], mustCapture: must });
    if (cnt[1]) capture.push({ label: name, order: 'wrong', rate: got[1] / cnt[1], mustCapture: false });
  }
  return { scenarios, violations: ctl.violations - before, together, capture };
}

export interface RateReport {
  setting: number;
  player: Player;
  games: number;
  rate: number;
  roleRatio: number;
  bbProb: number;
  rbProb: number;
}

/** Long-run machine rate (out / in), replay games count as neither in nor out. */
export function machineRate(spec: MachineSpec, setting: number, player: Player, games: number, seed: number): RateReport {
  const cm = new CompiledMachine(spec);
  return machineRateCompiled(cm, setting, player, games, seed);
}

export function machineRateCompiled(cm: CompiledMachine, setting: number, player: Player, games: number, seed: number): RateReport {
  const mc = new Machine(cm, setting, new Rng(seed));
  let inn = 0;
  let out = 0;
  let bonusOut = 0;
  let bb = 0;
  let rb = 0;
  let normalGames = 0;
  for (let g = 0; g < games; g++) {
    const prev = mc.mode;
    const r = mc.play(player);
    inn += r.bet;
    out += r.pay;
    if (r.mode !== 'normal') bonusOut += r.pay;
    else normalGames++;
    if (prev === 'normal' && mc.mode === 'BB') bb++;
    if (prev === 'normal' && mc.mode === 'RB') rb++;
  }
  return { setting: setting + 1, player, games, rate: out / inn, roleRatio: bonusOut / out, bbProb: normalGames / bb, rbProb: normalGames / rb };
}

export interface PassReport {
  setting: number;
  player: Player;
  trials: number;
  /** any window inside the 17,500-game run (strict interpretation) */
  passSliding: number;
  /** consecutive non-overlapping blocks (lenient interpretation) */
  passBlocks: number;
  failuresSliding: Record<string, number>;
}

/** Simulate the type test `trials` times and estimate the pass rate under two window interpretations. */
export function passRate(cm: CompiledMachine, reg: RegulationProfile, setting: number, player: Player, trials: number, seed: number): PassReport {
  const len = Math.max(...reg.tests.map((t) => t.games));
  const inP = new Float64Array(len + 1);
  const outP = new Float64Array(len + 1);
  const bonP = new Float64Array(len + 1);
  const failures: Record<string, number> = {};
  let passS = 0;
  let passB = 0;
  for (let t = 0; t < trials; t++) {
    const mc = new Machine(cm, setting, new Rng(seed + t * 7919));
    for (let g = 0; g < len; g++) {
      const r = mc.play(player);
      inP[g + 1] = inP[g] + r.bet;
      outP[g + 1] = outP[g] + r.pay;
      bonP[g + 1] = bonP[g] + (r.mode === 'normal' ? 0 : r.pay);
    }
    const check = (step: (w: number) => number) => {
      const reasons: string[] = [];
      for (const test of reg.tests) {
        let hi = 0;
        let lo = Infinity;
        for (let s = 0; s + test.games <= len; s += step(test.games)) {
          const e = s + test.games;
          const ratio = (outP[e] - outP[s]) / (inP[e] - inP[s]);
          if (ratio > hi) hi = ratio;
          if (ratio < lo) lo = ratio;
        }
        if (hi >= test.hi) reasons.push(`${test.games}G上限`);
        if (player === 'random' && test.lo !== null && lo <= test.lo) reasons.push(`${test.games}G下限`);
      }
      const W = reg.roleRatioGames;
      let worst = 0;
      for (let s = 0; s + W <= len; s += step(W)) {
        const o = outP[s + W] - outP[s];
        const ratio = o > 0 ? (bonP[s + W] - bonP[s]) / o : 0;
        if (ratio > worst) worst = ratio;
      }
      if (worst > reg.maxType1RoleRatio) reasons.push('役物比率');
      return reasons;
    };
    const rs = check(() => 1);
    if (rs.length === 0) passS++;
    for (const r of rs) failures[r] = (failures[r] ?? 0) + 1;
    if (check((w) => w).length === 0) passB++;
  }
  return { setting: setting + 1, player, trials, passSliding: passS / trials, passBlocks: passB / trials, failuresSliding: failures };
}
