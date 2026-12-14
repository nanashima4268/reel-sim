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

  add('BET', spec.bet <= reg.maxBet && spec.bb.bet <= reg.maxBet && spec.rb.bet <= reg.maxBet, `通常${spec.bet} / ボーナス中${spec.bb.bet}`);
  const maxPay = Math.max(...spec.roles.map((x) => x.pay));
  add('1回の払い出し', maxPay <= reg.maxPayPerWin, `最大${maxPay}枚`);
  add('リールのコマ数', r.n <= reg.maxSymbolsPerReel, `${r.n}コマ`);
  add('図柄の種類', spec.symbols.length <= reg.maxSymbolKinds, `${spec.symbols.length}種類`);
  add('設定数', spec.settings <= reg.maxSettings, `${spec.settings}段階`);
  for (let s = 0; s < spec.settings; s++) {
    const rp = spec.lottery.filter((e) => e.roles.some((id) => spec.roles.find((x) => x.id === id)?.kind === 'replay'));
    const p = rp.reduce((a, e) => a + e.weights[s], 0) / 65536;
    add(`リプレイ確率 設定${s + 1}`, p >= reg.minReplayProb, `1/${(1 / p).toFixed(3)}（1/${(1 / reg.minReplayProb).toFixed(3)}以上）`);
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
  /** per flag label: capture rate of the flagged roles under random presses */
  capture: { label: string; rate: number; mustCapture: boolean }[];
}

/**
 * Exhaustive control check: every flag x every stop order x every press position.
 * mustCapture flags (replay, high-frequency roles, in-bonus roles) should be 100%.
 */
export function controlCheck(spec: MachineSpec): ControlReport {
  const cm = new CompiledMachine(spec);
  const ctl = cm.control;
  const n = cm.reels.n;
  const orders = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0],
  ];
  const label = (mask: number) =>
    spec.roles.filter((_, i) => mask & (1 << i)).map((x) => x.name).join('+') || 'ハズレ';
  const flags = new Map<number, boolean>();
  const add = (mask: number, must: boolean) => flags.set(mask, (flags.get(mask) ?? false) || must);
  const smallOnly = spec.lottery.map((e) => cm.reels.mask(e.roles) & ~cm.bonusMask);
  for (const e of spec.lottery) {
    const mask = cm.reels.mask(e.roles);
    add(mask, (mask & cm.replayMask) !== 0 || spec.roles.some((r, i) => mask === 1 << i && r.id === 'PL'));
  }
  add(0, false);
  for (const held of [cm.bbMask, cm.rbMask]) for (const s of [0, ...smallOnly]) add(s | held, false);
  for (const e of [...spec.bb.lottery, ...spec.rb.lottery]) add(cm.reels.mask(e.roles), true);

  const before = ctl.violations;
  let scenarios = 0;
  const capture: ControlReport['capture'] = [];
  const pos = new Int8Array(3);
  for (const [mask, must] of flags) {
    let got = 0;
    let cnt = 0;
    for (const order of orders)
      for (let a = 0; a < n; a++)
        for (let b = 0; b < n; b++)
          for (let c = 0; c < n; c++) {
            pos.fill(-1);
            const press = [a, b, c];
            for (const r of order) pos[r] = ctl.decide(mask, mask, pos, r, press[r]);
            const done = cm.reels.completed([pos[0], pos[1], pos[2]]);
            if (mask && (done & mask) === mask) got++;
            cnt++;
            scenarios++;
          }
    if (mask) capture.push({ label: label(mask), rate: got / cnt, mustCapture: must });
  }
  return { scenarios, violations: ctl.violations - before, capture };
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
