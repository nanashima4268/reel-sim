/**
 * Dev-only page (fox-preview.html): machine #3's LCD in fixed states at fixed times, for before/after shots.
 * `?only=<case>` draws one; `__clip(case, ms, fps)` returns the frames of a case that goes on for `ms` more.
 */
import './console.css';
import type { FoxLever, FoxOutcome, FoxStage } from '../engine/show-m3.ts';
import * as THREE from 'three';
import { FoxPicture } from './fox-depth.ts';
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
  /** a stage that changes while the case plays (ms since its start) */
  steps?: (ms: number) => FoxStage;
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
  { name: 'rush-steps', v: {}, since: 200, steps: (ms) => pre('rush', Math.min(3, 1 + Math.floor(ms / 2600)), 2) },
  { name: 'part', v: {}, since: 3000, steps: (ms) => (ms < 2500 ? pre('rush', 3, 1) : { kind: 'normal', scene: 1, fires: 0 }), ev: [O(500, { kind: 'preFail', quiet: false, step: 'half', hold: 0 })] },
  { name: 'win-title', v: art(0), since: 6000, ev: [O(3600, { kind: 'artWin', hold: 0 })] },
  { name: 'held', v: { stage: { kind: 'held' } } },
  { name: 'big', v: { mode: 'BB', stage: { kind: 'bonus' } } },
  { name: 'prep', v: { stage: { kind: 'prep' }, art: { state: 'prep', left: 50, set: 1, net: 12 }, playing: true }, since: 3000 },
  { name: 'art', v: art(0), since: 3000 },
  { name: 'art-nav', v: art(0, 37, { nav: [2, 1, 3], playing: true }), since: 3000 },
  { name: 'art-notice', v: art(0, 37, { playing: true }), since: 3000, ev: [L(500, { notice: 3 })] },
  { name: 'add30', v: art(0), since: 3000, ev: [O(700, { kind: 'add', games: 30, tier: 4 })] },
  { name: 'add50', v: art(0), since: 3000, ev: [O(700, { kind: 'add', games: 50, tier: 5 })] },
  { name: 'battle1', v: art(1, 3), since: 3000 },
  { name: 'battle3', v: art(3, 1, { playing: true }), since: 3000, ev: [L(800, { judgeTier: 3 })] },
  { name: 'battle-win', v: art(3, 1), since: 3000, ev: [O(400, { kind: 'cont', set: 3, step: 'half', hold: 0 })] },
  { name: 'cont-title', v: art(0, 50), since: 6000, ev: [O(3400, { kind: 'cont', set: 3, step: 'half', hold: 0 })] },
  { name: 'end', v: {}, since: 9000, ev: [O(6000, { kind: 'end', sets: 3, games: 163, step: 'half', hold: 0 }, { sets: 3, games: 163, net: 231 })] },
];

const view = (c: Case): FoxView => ({ stage: { kind: 'normal', scene: 0, fires: 0 }, mode: 'normal', art: null, nav: null, stopped: [false, false, false], playing: false, ...c.v });

const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true });
/** `?flat`: the 2D fallback, as if the pictures of the solid scenes had not arrived */
const flat = params.has('flat');

/** a new screen whose pictures have arrived */
async function screen(): Promise<FoxPicture> {
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const s = new FoxScreen(canvas);
  await Promise.all([...(s as unknown as { pics: Map<string, HTMLImageElement> }).pics.values()].map((i) => i.decode()));
  const p = new FoxPicture(s, matchMedia('(prefers-reduced-motion: reduce)').matches);
  if (!flat) {
    await p.load();
    p.prepare(renderer);
  }
  return p;
}

const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ toneMapped: false }));
const whole = new THREE.Scene();
whole.add(sheet);
/** the picture as the cabinet shows it */
function shown(p: FoxPicture): HTMLCanvasElement {
  const out = document.createElement('canvas');
  const from = p.solid ? renderer.domElement : p.screen.canvas;
  if (p.solid) {
    renderer.setSize(p.target.width, p.target.height, false);
    sheet.material.map = p.target.texture;
    sheet.material.needsUpdate = true;
    renderer.render(whole, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1));
  }
  out.width = from.width & ~1;
  out.height = from.height & ~1;
  out.getContext('2d')!.drawImage(from, 0, 0);
  return out;
}

/** plays a case up to its shot, then on for `ms`; `each` sees every frame */
async function play(c: Case, ms = 0, each?: (p: FoxPicture, t: number) => void): Promise<FoxPicture> {
  const p = await screen();
  const evs = [...(c.ev ?? [])].sort((a, b) => b[0] - a[0]);
  const start = T - Math.max(c.since ?? 0, evs[0]?.[0] ?? 0, 34);
  const v = view(c);
  // what came before the stage of this case, so that its entry plays
  if (c.since) p.draw(renderer, start - 40, view({ name: '', v: {} }));
  for (let i = 0, t = start; t <= T + ms; t += 1000 / 60) {
    while (i < evs.length && T - evs[i][0] <= t) evs[i++][1](p.screen, t);
    if (c.steps) v.stage = c.steps(t - start);
    p.draw(renderer, t, v);
    each?.(p, t);
  }
  return p;
}

const root = document.getElementById('root')!;
for (const c of CASES) {
  if (only !== null && c.name !== only) continue;
  const p = await play(c);
  const fig = document.createElement('figure');
  fig.dataset.name = c.name;
  const cap = document.createElement('figcaption');
  cap.textContent = c.name;
  fig.append(shown(p), cap);
  root.append(fig);
  p.target.dispose();
}

const find = (name: string) => CASES.find((c) => c.name === name)!;

/** frames of a case as JPEG data URLs, from its first event on. All of one size: that of the solid scenes */
async function clip(name: string, ms: number, fps: number): Promise<string[]> {
  const out: string[] = [];
  let next = -1;
  await play(find(name), ms, (p, t) => {
    if (next < 0) next = t;
    if (t < next - 1) return;
    next += 1000 / fps;
    const c = document.createElement('canvas');
    c.width = 960;
    c.height = 708;
    c.getContext('2d')!.drawImage(shown(p), 0, 0, c.width, c.height);
    out.push(c.toDataURL('image/jpeg', 0.92));
  });
  return out;
}

/** how many bytes of the screen differ between a win and a loss while the pause before the result lasts */
async function same(): Promise<Record<string, number>> {
  const HOLD = 1500;
  const pairs: [string, Partial<FoxView>, FoxOutcome, FoxOutcome][] = [
    ['前兆', { stage: pre('rush', 3, 3) }, { kind: 'preWin', target: 'art', step: 'half', hold: HOLD }, { kind: 'preFail', quiet: false, step: 'half', hold: HOLD }],
    ['対決', art(3, 1), { kind: 'cont', set: 3, step: 'half', hold: HOLD }, { kind: 'end', sets: 2, games: 100, step: 'half', hold: HOLD }],
  ];
  const out: Record<string, number> = {};
  for (const [name, v, win, loss] of pairs) {
    const shots = [];
    for (const o of [win, loss]) {
      const list: Uint8ClampedArray[] = [];
      let n = 0;
      await play({ name, v, since: 1000, ev: [O(HOLD, o)] }, -40, (p, t) => {
        if (t < T - HOLD || n++ % 6) return;
        const c = shown(p);
        list.push(c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data);
      });
      shots.push(list);
    }
    const [a, b] = shots;
    out[name] = a.length ? a.reduce((m, px, i) => m + px.reduce((k, x, j) => k + (x === b[i][j] ? 0 : 1), 0), 0) : -1;
  }
  return out;
}

/** ms for one new picture of a case, read back at the end; the first ones build shaders and are not counted */
async function perf(name: string): Promise<number> {
  const p = await play(find(name));
  const v = view(find(name));
  const px = new Uint8Array(4);
  const sync = () => (p.solid ? renderer.readRenderTargetPixels(p.target, 0, 0, 1, 1, px) : p.screen.canvas.getContext('2d')!.getImageData(0, 0, 1, 1));
  const n = 300;
  let t0 = 0;
  for (let i = -40; i <= n; i++) {
    if (i === 1) (sync(), (t0 = performance.now()));
    p.draw(renderer, T + (i + 41) * 34, v);
  }
  sync();
  return (performance.now() - t0) / n;
}
Object.assign(window, { __ready: true, __clip: clip, __same: same, __time: perf });
