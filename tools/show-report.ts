/**
 * Expectation report for the machine #2 presentation (design: docs/specs/presentation.md).
 *   node tools/show-report.ts [games per setting=2000000] [--json out.json]
 * For every effect: how often it appears (per 8,000 games) and how often the player has won
 * when it appears ("expectation"), by simulation with the navigation followed. Lever effects in the
 * normal state are also computed exactly from the tables, as a check of the simulation.
 * Exits non-zero when a tier order is reversed (setting 1 and 6) or a setting-1 value is outside
 * its target range (expectations rise with the setting, so the targets are for setting 1).
 */
import { writeFileSync } from 'node:fs';
import { AtController } from '../src/engine/at.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { Director, LEVER_FX, playShow, TIERS } from '../src/engine/show.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import { task } from './parallel.ts';

const DAY = 8000; // `scene:` rows below give the chance of 高確 while that scene shows

/** targets from docs/specs/presentation.md: [min, max] expectation, by key */
const TARGET: Record<string, [number, number]> = {
  'normal:pick0': [0.05, 0.1], 'normal:pick1': [0.1, 0.2], 'normal:pick2': [0.2, 0.35], 'normal:pick3': [0.4, 0.6], 'normal:pick4': [0.7, 0.9], 'normal:pick5': [1, 1],
  'title:0': [0.15, 0.25], 'title:1': [0.3, 0.4], 'title:2': [0.45, 0.6], 'title:3': [0.65, 0.8], 'title:4': [0.85, 0.95], 'title:5': [1, 1],
  'ups:0': [0.3, 0.42], 'ups:1': [0.55, 0.7], 'ups:2': [0.85, 0.96], 'ups:3': [1, 1],
  'judge:0': [0.4, 0.5], 'judge:1': [0.5, 0.65], 'judge:2': [0.65, 0.8], 'judge:3': [0.8, 0.92], 'judge:4': [0.9, 1], 'judge:5': [1, 1],
  'pre:enter': [0.4, 0.6], 'pre:deep2': [0.7, 0.8], 'pre:quiet': [0, 0], 'pre:long': [1, 1],
};

type Count = { n: number; hit: number };
const add = (m: Map<string, Count>, k: string, hit: boolean) => {
  const c = m.get(k) ?? { n: 0, hit: 0 };
  c.n++;
  if (hit) c.hit++;
  m.set(k, c);
};

/** one setting's counts over `games` games (runs in a worker: tools/parallel.ts) */
export function simulate(cm: CompiledMachine, setting: number, seed: number, games: number) {
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const m = new Machine(cm, setting, new Rng(seed));
  const at = new AtController(cm, setting, new Rng(seed ^ 0x2468ace0));
  const dir = new Director(M2_SHOW, setting, seed ^ 0x0f0f0f0f);
  const prng = new Rng(seed ^ 7);
  const c = new Map<string, Count>();
  // per 前兆: what it showed, settled when it ends
  let cur: { deep2: boolean; title: number; rush: boolean; ups: number; long: boolean } | null = null;
  for (let i = 0; i < games; i++) {
    const before = dir.stage;
    if (before.kind === 'normal' && at.state === 'normal') add(c, `scene:${before.scene}`, at.highLeft > 0);
    const g = playShow(m, at, dir, tagOf, prng);
    const L = dir.lastLever;
    if (L) {
      add(c, `${L.ctx}:${g.lever.fx}`, L.hit);
      add(c, `ore:${g.lever.ore}`, L.hit);
    }
    if (g.lever.judgeTier >= 0) add(c, `judge:${g.lever.judgeTier}`, g.events.some((e) => e.type === 'setStart'));
    if (g.lever.notice >= 0) add(c, `notice:${g.lever.notice}`, true);
    if (before.kind === 'pre') {
      cur ??= { deep2: false, title: -1, rush: false, ups: 0, long: false };
      if (before.phase === 'deep2') cur.deep2 = true;
      if (before.phase === 'rush') (cur.rush = true), (cur.title = before.title), (cur.ups = before.ups + Number(g.lever.up));
      if (before.total > 12) cur.long = true;
    }
    for (const o of g.after.outcomes) {
      if ((o.kind === 'preWin' || o.kind === 'preFail') && cur) {
        const real = o.kind === 'preWin';
        add(c, 'pre:enter', real);
        if (cur.deep2) add(c, 'pre:deep2', real);
        if (cur.rush) add(c, `title:${cur.title}`, real), add(c, `ups:${cur.ups}`, real);
        if (o.kind === 'preFail' && o.quiet) add(c, 'pre:quiet', false);
        if (cur.long) add(c, 'pre:long', real);
        cur = null;
      }
      if (o.kind === 'czWin' || o.kind === 'czFail') add(c, 'cz:result', o.kind === 'czWin');
      if (o.kind === 'add') add(c, `add:${o.games}`, true);
      if (o.kind === 'end') add(c, `screen:${o.screen}`, true);
    }
    if (g.after.outcomes.some((o) => o.kind === 'preGoOn')) add(c, 'pre:goOn', true);
  }
  return c;
}

/** exact expectation of normal-state lever effects from the tables (no 前兆 running) */
function exactNormal(spec: MachineSpec, setting: number) {
  const byTag = new Map<string, number>();
  for (const e of spec.lottery) if (e.tag) byTag.set(e.tag, (byTag.get(e.tag) ?? 0) + e.weights[setting] / 65536);
  byTag.set('none', 1 - [...byTag.values()].reduce((a, b) => a + b, 0));
  const fx = LEVER_FX.map(() => ({ n: 0, hit: 0 }));
  for (const [tag, p] of byTag) {
    const a = spec.at!.normal[tag];
    const pa = (a?.at?.[setting] ?? 0) / 65536;
    const win = pa + (1 - pa) * ((a?.cz?.[setting] ?? 0) / 65536);
    const row = M2_SHOW.lever.normal[tag] ?? M2_SHOW.lever.normal.weak;
    const zl = row.lose.reduce((x, y) => x + y, 0);
    const zw = row.win.reduce((x, y) => x + y, 0);
    LEVER_FX.forEach((_, i) => {
      fx[i].n += p * ((1 - win) * (row.lose[i] / zl) + win * (row.win[i] / zw));
      fx[i].hit += p * win * (row.win[i] / zw);
    });
  }
  return Object.fromEntries(LEVER_FX.map((k, i) => [k, fx[i].n ? fx[i].hit / fx[i].n : 0]));
}

if (import.meta.main) {
  const N = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 2_000_000);
  const jsonOut = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
  const spec = makeM2Form(M2);
  const sim = task(import.meta.url, 'simulate', simulate);
  const pct = (x: number) => (x * 100).toFixed(1).padStart(5) + '%';
  const report: Record<string, unknown> = { games: N, settings: {} };
  const failures: string[] = [];
  const runs = [0, 5].map((setting) => ({ setting, counts: sim(spec, setting, 31 + setting, N) }));
  for (const { setting, counts } of runs) {
    const c = await counts;
    const ex = exactNormal(spec, setting);
    const rows: Record<string, { perDay: number; exp: number; n: number }> = {};
    for (const [k, v] of [...c].sort(([a], [b]) => a.localeCompare(b))) rows[k] = { perDay: (v.n / N) * DAY, exp: v.hit / v.n, n: v.n };
    console.log(`\n=== 設定${setting + 1}（${N.toLocaleString()}G、ナビどおり） ===`);
    console.log('key'.padEnd(18), '1日(8000G)', '期待度', '  件数', ' 計算値（通常時のレバー、前兆なし）');
    for (const [k, r] of Object.entries(rows)) {
      const exact = k.startsWith('normal:') ? pct(ex[k.slice(7)]) : '';
      const tgt = TARGET[k];
      const bad = setting === 0 && tgt && r.n >= 30 && (r.exp < tgt[0] - 0.005 || r.exp > tgt[1] + 0.005);
      if (bad) failures.push(`設定${setting + 1} ${k} ${pct(r.exp)} 目標 ${pct(tgt[0])}〜${pct(tgt[1])}`);
      console.log(k.padEnd(18), r.perDay.toFixed(2).padStart(9), pct(r.exp), String(r.n).padStart(7), exact, tgt ? `目標 ${pct(tgt[0])}〜${pct(tgt[1])}${bad ? ' ×' : ''}` : '');
    }
    // tier order: higher tiers never less likely to be a win
    for (const [prefix, keys] of [
      ['normal:pick', [0, 1, 2, 3, 4, 5].map((t) => `normal:pick${t}`)],
      ['title', [0, 1, 2, 3, 4, 5].map((t) => `title:${t}`)],
      ['ups', [0, 1, 2, 3].map((t) => `ups:${t}`)],
      ['judge', [0, 1, 2, 3, 4, 5].map((t) => `judge:${t}`)],
    ] as const) {
      const vals = keys.filter((k) => rows[k] && rows[k].n >= 30).map((k) => [k, rows[k].exp] as const);
      for (let i = 1; i < vals.length; i++)
        if (vals[i][1] + 0.005 < vals[i - 1][1]) failures.push(`設定${setting + 1} ${prefix} の順が逆転：${vals[i - 1][0]} ${pct(vals[i - 1][1])} > ${vals[i][0]} ${pct(vals[i][1])}`);
    }
    (report.settings as Record<string, unknown>)[setting + 1] = { rows, exactNormal: ex };
  }
  console.log('\n色：' + TIERS.map((t, i) => `${i}=${t}`).join(' '));
  if (jsonOut) writeFileSync(jsonOut, JSON.stringify(report, null, 1));
  if (failures.length) {
    console.log('\n目標外・逆転：\n' + failures.join('\n'));
    process.exit(1);
  }
  console.log('\nすべて目標の範囲内');
}
