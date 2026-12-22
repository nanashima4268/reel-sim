/**
 * Expectation report for the machine #3 presentation (design: docs/specs/presentation-m3.md).
 *   node tools/show-report-m3.ts [games per setting=2000000]
 * For every effect: how often it appears (per 8,000 games) and how often the player has won when it appears. The player
 * follows the navigation and lines up a bonus once it is announced. Exits non-zero when a tier order is reversed
 * (settings 1 and 6) or a setting-1 value is outside its target range.
 */
import { ArtController } from '../src/engine/art.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { FoxDirector, playFox, STEPS } from '../src/engine/show-m3.ts';
import { makeM3Form } from '../src/machines/m3.ts';
import { M3 } from '../src/machines/m3-final.ts';
import { M3_SHOW } from '../src/machines/m3-show.ts';
import { task } from './parallel.ts';

const DAY = 8000;

/** targets from docs/specs/presentation-m3.md: [min, max] expectation by key, setting 1 */
export const TARGET: Record<string, [number, number]> = {
  'normal:mask0': [0.05, 0.1], 'normal:mask1': [0.1, 0.2], 'normal:mask2': [0.2, 0.35], 'normal:mask3': [0.4, 0.6], 'normal:mask4': [0.7, 0.9], 'normal:mask5': [1, 1],
  'title:0': [0.08, 0.15], 'title:1': [0.15, 0.25], 'title:2': [0.3, 0.45], 'title:3': [0.5, 0.65], 'title:4': [0.75, 0.9], 'title:5': [1, 1],
  'ups:0': [0.12, 0.25], 'ups:1': [0.55, 0.7], 'ups:2': [0.8, 0.96], 'ups:3': [1, 1],
  'judge:0': [0.22, 0.35], 'judge:1': [0.35, 0.5], 'judge:2': [0.5, 0.65], 'judge:3': [0.65, 0.8], 'judge:4': [0.85, 0.95], 'judge:5': [1, 1],
  'pre:enter': [0.28, 0.38], 'pre:deep2': [0.55, 0.75], 'pre:quiet': [0, 0], 'pre:long': [1, 1],
  'step:none': [0.15, 0.35], 'step:half': [0.45, 0.55], 'step:gap': [0.75, 0.85],
  'fires:3': [1, 1],
};
/** orders that must rise: [prefix, count] */
const ORDERED: [string, number][] = [['normal:mask', 6], ['title:', 6], ['ups:', 4], ['judge:', 6]];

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
  const art = new ArtController(cm, setting, new Rng(seed ^ 0x2468ace0));
  const dir = new FoxDirector(M3_SHOW, seed ^ 0x0f0f0f0f);
  const prng = new Rng(seed ^ 7);
  const c = new Map<string, Count>();
  let cur: { games: number; deep2: boolean; title: number; ups: number; quiet: boolean } | null = null;
  for (let i = 0; i < games; i++) {
    const before = dir.stage;
    if (before.kind === 'normal' && art.state === 'normal') {
      add(c, `scene:${before.scene}`, art.highLeft > 0);
    }
    if (before.kind === 'pre') {
      cur ??= { games: 0, deep2: false, title: -1, ups: -1, quiet: false };
      cur.games++;
      if (before.phase === 'deep2') cur.deep2 = true;
      if (before.phase === 'rush' || before.phase === 'shot') cur.title = before.title;
    }
    const g = playFox(m, art, dir, tagOf, prng);
    if (cur && before.kind === 'pre' && before.phase === 'rush') cur.ups = before.ups + Number(g.lever.up);
    const L = dir.lastLever;
    if (L) {
      add(c, `${L.ctx}:${g.lever.fx}`, L.hit);
      add(c, `lamp:${g.lever.lamp}`, L.hit);
    }
    if (g.lever.judgeTier >= 0) add(c, `judge:${g.lever.judgeTier}`, g.events.some((e) => e.type === 'setStart'));
    for (const o of g.outcomes) {
      if (o.kind === 'preWin' || o.kind === 'preFail') {
        const ctx = o.kind === 'preWin' ? `step:${o.step}` : o.quiet ? '' : `step:${o.step}`;
        if (ctx) (add(c, ctx, o.kind === 'preWin'), add(c, `pre${ctx}`, o.kind === 'preWin'));
        if (o.kind === 'preFail' && o.quiet && cur) cur.quiet = true;
      }
      if (o.kind === 'cont' || o.kind === 'end') (add(c, `step:${o.step}`, o.kind === 'cont'), add(c, `battle${`step:${o.step}`}`, o.kind === 'cont'));
      if (o.kind === 'add') add(c, `add:${o.games}`, true);
      if (o.kind === 'bonus') add(c, `bonus:${o.at}`, true);
      if (o.kind === 'preWin' && o.target === 'bonus') add(c, 'bonus:rush', true);
      if (o.kind === 'artWin') add(c, 'art:noPre', true);
    }
    if (cur && dir.stage.kind !== 'pre') {
      // the 前兆 ended: real when anything was won (an announcement, a bonus lined up, ART)
      const real = g.outcomes.some((o) => o.kind === 'preWin' || o.kind === 'bonus' || o.kind === 'artWin') || dir.stage.kind !== 'normal';
      add(c, 'pre:enter', real);
      if (cur.deep2) add(c, 'pre:deep2', real);
      if (cur.title >= 0 && !cur.quiet) add(c, `title:${cur.title}`, real);
      if (cur.ups >= 0) add(c, `ups:${cur.ups}`, real);
      if (cur.quiet) add(c, 'pre:quiet', real);
      if (cur.games > 16) add(c, 'pre:long', real);
      cur = null;
    }
    // fox fires: the state they were drawn in, which is the state when they first show
    if (dir.firesDrawn) add(c, `fires:${dir.firesDrawn}`, art.highLeft > 0);
    if (g.events.some((e) => e.type === 'artWin')) add(c, 'art:win', true);
    if (g.newBonus) add(c, 'bonus:drawn', true);
  }
  return c;
}

if (import.meta.main) {
  const N = Number(process.argv.find((a) => /^\d+$/.test(a)) ?? 2_000_000);
  const spec = makeM3Form(M3);
  const sim = task(import.meta.url, 'simulate', simulate);
  const pct = (x: number) => (x * 100).toFixed(1).padStart(5) + '%';
  let bad = 0;
  const results = [0, 5].map((s) => ({ s, counts: sim(spec, s, 11 + s, N) }));
  for (const { s, counts } of results) {
    const c = await counts;
    console.log(`\n設定${s + 1}（${N.toLocaleString()}G）  回数/8000G  期待度  目標`);
    const keys = [...c.keys()].sort();
    for (const k of keys) {
      const v = c.get(k)!;
      const e = v.hit / v.n;
      const t = TARGET[k];
      const out = s === 0 && t && (e < t[0] - 1e-9 || e > t[1] + 1e-9);
      if (out) bad++;
      console.log(`${k.padEnd(18)} ${((v.n / N) * DAY).toFixed(1).padStart(8)}  ${pct(e)}  ${t ? `${pct(t[0])}〜${pct(t[1])}` : ''}${out ? '  ← 目標外' : ''}`);
    }
    for (const [p, n] of ORDERED) {
      const es = Array.from({ length: n }, (_, i) => c.get(p + i)).map((v) => (v && v.n > 30 ? v.hit / v.n : null));
      for (let i = 1; i < n; i++) {
        const a = es[i - 1];
        const b = es[i];
        if (a !== null && b !== null && b < a) (bad++, console.log(`逆転: ${p}${i - 1} ${pct(a)} > ${p}${i} ${pct(b)}`));
      }
    }
    for (const [p, list] of [['step:', STEPS]] as const) {
      const es = list.map((x) => c.get(p + x)).map((v) => (v ? v.hit / v.n : 0));
      for (let i = 1; i < es.length; i++) if (es[i] < es[i - 1]) (bad++, console.log(`逆転: ${p}${list[i - 1]} > ${p}${list[i]}`));
    }
  }
  console.log(bad ? `\n${bad}件が目標外か逆転` : '\nすべて目標内');
  process.exit(bad ? 1 : 0);
}
