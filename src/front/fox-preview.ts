/**
 * Dev-only page (fox-preview.html): machine #3's LCD in fixed states at fixed times, for before/after shots.
 * `?only=<case>` draws one; `__clip(case, ms, fps)` returns the frames of a case that goes on for `ms` more.
 */
import './console.css';
import type { FoxLever, FoxOutcome, FoxStage } from '../engine/show-m3.ts';
import { FoxScreen, type FoxView } from './fox-screen.ts';

await Promise.all([document.fonts.load('32px Matsuri', '狐'), document.fonts.load('32px Omatsuri', '大')]);

const T = 100000;
const W = 640;
const H = Math.round((640 * 155) / 210);
const params = new URLSearchParams(location.search);
const only = params.get('only');

type Ev = [number, (s: FoxScreen, t: number) => void];
interface Case {
  name: string;
  v: Partial<FoxView>;
  /** events: [ms before the shot, what] */
  ev?: Ev[];
  /** stage shown since (ms before the shot) */
  since?: number;
}
const L = (ms: number, l: Partial<FoxLever>): Ev => [ms, (s, t) => s.lever(t, { fx: 'none', lamp: 'none', flash: false, up: false, close: false, notice: -1, judgeTier: -1, ...l } as FoxLever)];
const S = (ms: number, n: number): Ev => [ms, (s, t) => s.stop(t, n)];
const O = (ms: number, o: FoxOutcome, end?: { sets: number; games: number; net: number }): Ev => [ms, (s, t) => s.outcome(t, o, end)];
const pre = (phase: 'pre' | 'deep' | 'deep2' | 'rush' | 'shot', step = 0, title = 0): FoxStage => ({ kind: 'pre', phase, left: 3, total: 8, step, title: title as 0, ups: 0 });
const art = (battle: number, left = 37, extra: Partial<FoxView> = {}): Partial<FoxView> => ({ stage: { kind: 'art', battle }, art: { state: 'art', left, set: 2, net: 212 }, ...extra });

const CASES: Case[] = [
  { name: 'street', v: {} },
  { name: 'forest', v: { stage: { kind: 'normal', scene: 1, fires: 0 } } },
  { name: 'fires3', v: { stage: { kind: 'normal', scene: 0, fires: 3 } } },
  { name: 'lever-lantern', v: {}, ev: [L(500, { fx: 'lantern' })] },
  { name: 'lever-drum', v: {}, ev: [L(400, { fx: 'drum' })] },
  { name: 'lever-dark', v: {}, ev: [L(500, { fx: 'dark' })] },
  { name: 'cut0', v: {}, ev: [L(700, { fx: 'mask0' })] },
  { name: 'cut3', v: {}, ev: [L(700, { fx: 'mask3' })] },
  { name: 'cut5', v: {}, ev: [L(700, { fx: 'mask5' })] },
  { name: 'flash', v: {}, ev: [L(1000, { flash: true }), S(100, 3)] },
  { name: 'deep', v: { stage: pre('deep') }, since: 3000 },
  { name: 'deep-band', v: { stage: pre('deep') }, since: 700 },
  { name: 'deep2', v: { stage: pre('deep2') }, since: 3000 },
  { name: 'rush1', v: { stage: pre('rush', 1, 1) }, since: 3000 },
  { name: 'rush2', v: { stage: pre('rush', 2, 2) }, since: 3000 },
  { name: 'rush3', v: { stage: pre('rush', 3, 3) }, since: 3000 },
  { name: 'rush-steps', v: { stage: pre('rush', 1, 2) }, since: 200 },
  { name: 'part', v: { stage: pre('rush', 3, 1) }, since: 3000, ev: [O(500, { kind: 'preFail', quiet: false, step: 'half', hold: 0 })] },
  { name: 'win-title', v: art(0), since: 6000, ev: [O(3600, { kind: 'artWin', hold: 0 })] },
  { name: 'held', v: { stage: { kind: 'held' } } },
  { name: 'big', v: { mode: 'BB', stage: { kind: 'bonus' } } },
  { name: 'prep', v: { stage: { kind: 'prep' }, art: { state: 'prep', left: 50, set: 1, net: 12 }, playing: true }, since: 3000 },
  { name: 'art', v: art(0), since: 3000 },
  { name: 'art-nav', v: art(0, 37, { nav: [2, 1, 3], playing: true }), since: 3000 },
  { name: 'art-notice', v: art(0, 37, { playing: true }), since: 3000, ev: [L(500, { notice: 3 })] },
  { name: 'add30', v: art(0), since: 3000, ev: [O(700, { kind: 'add', games: 30, tier: 4 })] },
  { name: 'battle1', v: art(1, 3), since: 3000 },
  { name: 'battle3', v: art(3, 1, { playing: true }), since: 3000, ev: [L(800, { judgeTier: 3 })] },
  { name: 'battle-win', v: art(3, 1), since: 3000, ev: [O(400, { kind: 'cont', set: 3, step: 'half', hold: 0 })] },
  { name: 'cont-title', v: art(0, 50), since: 6000, ev: [O(3400, { kind: 'cont', set: 3, step: 'half', hold: 0 })] },
  { name: 'end', v: {}, since: 9000, ev: [O(6000, { kind: 'end', sets: 3, games: 163, step: 'half', hold: 0 }, { sets: 3, games: 163, net: 231 })] },
];

const view = (c: Case): FoxView => ({ stage: { kind: 'normal', scene: 0, fires: 0 }, mode: 'normal', art: null, nav: null, stopped: [false, false, false], playing: false, ...c.v });

/** a new screen whose pictures have arrived */
async function screen(): Promise<FoxScreen> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const s = new FoxScreen(canvas);
  await (s as unknown as { ready?: Promise<unknown> }).ready;
  const pics = (s as unknown as { pics?: Map<string, HTMLImageElement> }).pics;
  if (pics) await Promise.all([...pics.values()].map((i) => i.decode()));
  return s;
}

/** plays a case up to its shot, then on for `ms`; `each` sees every frame */
async function play(c: Case, ms = 0, each?: (s: FoxScreen, t: number) => void, from = 0): Promise<FoxScreen> {
  const s = await screen();
  const evs = [...(c.ev ?? [])].sort((a, b) => b[0] - a[0]);
  const start = T - Math.max(c.since ?? 0, evs[0]?.[0] ?? 0, 34) - from;
  const v = view(c);
  // what came before the stage of this case, so that its entry plays
  if (c.since) s.frame(start - 40, view({ name: '', v: {} }));
  for (let i = 0, t = start; t <= T + ms; t += 1000 / 60) {
    while (i < evs.length && T - evs[i][0] <= t) evs[i++][1](s, t);
    if (c.name === 'rush-steps') v.stage = pre('rush', Math.min(3, 1 + Math.floor(Math.max(0, t - start) / 2600)), 2);
    s.frame(t, v);
    each?.(s, t);
  }
  return s;
}

const root = document.getElementById('root')!;
for (const c of CASES) {
  if (only !== null && c.name !== only) continue;
  const s = await play(c);
  const fig = document.createElement('figure');
  fig.dataset.name = c.name;
  const cap = document.createElement('figcaption');
  cap.textContent = c.name;
  fig.append(s.canvas, cap);
  root.append(fig);
}

/** frames of a case as JPEG data URLs, from its first event on */
async function clip(name: string, ms: number, fps: number): Promise<string[]> {
  const out: string[] = [];
  let next = -1;
  await play(CASES.find((c) => c.name === name)!, ms, (s, t) => {
    if (next < 0) next = t;
    if (t < next - 1) return;
    next += 1000 / fps;
    out.push(s.canvas.toDataURL('image/jpeg', 0.92));
  });
  return out;
}
Object.assign(window, { __ready: true, __clip: clip });
