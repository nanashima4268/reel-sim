import { loadIllustrations } from './end-art.ts';
/** Dev-only page (lcd-preview.html): the machine #2 LCD in fixed states at fixed times, for before/after shots. */
import * as THREE from 'three';
import type { AfterShow, LeverShow, Outcome, Stage } from '../../engine/show.ts';
import { RUBY_THEMES } from '../art-m2.ts';
import { type LcdFrame, LCD_H, LCD_W, LcdScreen } from './screen.ts';
import { loadTitleGlyphs } from './announce.ts';
import { loadLcdFonts } from './draw.ts';
import { loadRock } from './mine-light.ts';
import { crafted } from '../craft.ts';

await Promise.all([loadLcdFonts(), loadTitleGlyphs(), loadIllustrations(), loadRock()]);
new LcdScreen(RUBY_THEMES[0]); // orders what its rooms are made of
await crafted();

const params = new URLSearchParams(location.search);
const theme = RUBY_THEMES[Number(params.get('theme') ?? 0)];
const only = params.get('only');

const T = 100000;
const frame = (f: Partial<LcdFrame>): LcdFrame => ({
  stage: { kind: 'normal', scene: 0 }, set: 0, setLeft: 0, gapLeft: 0, net: 0, czLeft: 0, czGames: 10,
  nav: null, stopped: [false, false, false], stopsDone: 0, end: null, scene: 0, ...f,
});
const lever = (f: Partial<LeverShow>): LeverShow => ({ fx: 'none', ore: 'none', flash: false, up: false, notice: -1, judgeTier: -1, ...f });
const pre = (phase: 'pre' | 'deep' | 'deep2' | 'rush' | 'shot', left: number, step = 0, title = 0): Stage => ({ kind: 'pre', phase, left, total: 8, step, title: title as 0, ups: 0 });
const after = (...o: Outcome[]): AfterShow => ({ outcomes: o, screen: null });

interface Case {
  name: string;
  f: Partial<LcdFrame>;
  /** events: [ms before the shot, what] */
  ev?: [number, (s: LcdScreen, t: number) => void][];
  /** stage shown since (ms before the shot) */
  since?: number;
}
const L = (ms: number, show: Partial<LeverShow>): [number, (s: LcdScreen, t: number) => void] => [ms, (s, t) => s.lever(t, lever(show))];
const S = (ms: number, k: number): [number, (s: LcdScreen, t: number) => void] => [ms, (s, t) => s.stop(t, k)];
const A = (ms: number, ...o: Outcome[]): [number, (s: LcdScreen, t: number) => void] => [ms, (s, t) => s.settle(t, after(...o))];
const atF = (f: Partial<LcdFrame>): Partial<LcdFrame> => ({ stage: { kind: 'at', judge: 0 }, set: 2, setLeft: 37, net: 212, ...f });

const CASES: Case[] = [
  { name: 'normal', f: {} },
  { name: 'normal-scene1', f: { stage: { kind: 'normal', scene: 1 } } },
  { name: 'lever-lantern', f: {}, ev: [L(350, { fx: 'lantern' })] },
  { name: 'lever-rock', f: {}, ev: [L(450, { fx: 'rock' })] },
  { name: 'lever-quake', f: {}, ev: [L(250, { fx: 'quake' })] },
  { name: 'lever-pick0', f: {}, ev: [L(500, { fx: 'pick0' })] },
  { name: 'lever-pick3', f: {}, ev: [L(500, { fx: 'pick3' })] },
  { name: 'lever-pick5', f: {}, ev: [L(500, { fx: 'pick5' })] },
  { name: 'stop1-ore-red', f: {}, ev: [L(900, { ore: 'red' }), S(300, 1)] },
  { name: 'stop3-flash', f: { stopsDone: 3 }, ev: [L(1500, { ore: 'blue', flash: true }), S(1000, 1), S(500, 2), S(120, 3)] },
  { name: 'pre-inner', f: { stage: pre('pre', 8), scene: 1 }, since: 2000 },
  { name: 'pre-deep', f: { stage: pre('deep', 5) }, since: 2000 },
  { name: 'pre-deep2', f: { stage: pre('deep2', 5) }, since: 2000 },
  { name: 'rush-1-yellow', f: { stage: pre('rush', 3, 1, 2) }, since: 1000, ev: [L(500, {})] },
  { name: 'rush-2-yellow', f: { stage: pre('rush', 2, 2, 2) }, since: 1000, ev: [L(500, {})] },
  { name: 'rush-3-red', f: { stage: pre('rush', 1, 3, 3) }, since: 1000, ev: [L(500, { fx: 'quake' })] },
  { name: 'pre-win-cz', f: { stage: pre('rush', 1, 3, 3) }, since: 3000, ev: [A(400, { kind: 'preWin', target: 'cz', hold: 0 })] },
  { name: 'pre-win-direct', f: { stage: pre('rush', 1, 3, 4) }, since: 3000, ev: [A(400, { kind: 'preWin', target: 'direct', hold: 0 })] },
  { name: 'pre-fail', f: { stage: pre('rush', 1, 3, 1) }, since: 3000, ev: [A(500, { kind: 'preFail', quiet: false, hold: 0 })] },
  { name: 'cz', f: { stage: { kind: 'cz', left: 6, games: 10 }, czLeft: 6 }, ev: [L(500, { fx: 'pick2' })] },
  { name: 'cz-plain', f: { stage: { kind: 'cz', left: 3, games: 10 }, czLeft: 3 }, since: 2000 },
  { name: 'cz-win', f: { stage: { kind: 'cz', left: 4, games: 10 }, czLeft: 4 }, ev: [A(400, { kind: 'czWin', hold: 0 })] },
  { name: 'at-nav', f: atF({ nav: [2, 3, 1], stopsDone: 1, stopped: [false, false, true] }) },
  { name: 'at-notice', f: atF({ nav: null }), ev: [L(400, { fx: 'pick3', notice: 3 })] },
  { name: 'at-add50', f: atF({ setLeft: 87 }), ev: [A(400, { kind: 'add', games: 50, tier: 3, hold: 0 })] },
  { name: 'at-add100', f: atF({ setLeft: 137 }), ev: [A(400, { kind: 'add', games: 100, tier: 5, hold: 0 })] },
  { name: 'at-wide', f: atF({ set: 12, setLeft: 237, net: 2138 }) },
  { name: 'at-judge3', f: atF({ stage: { kind: 'at', judge: 3 }, setLeft: 1 }), ev: [L(600, { judgeTier: 3 })] },
  { name: 'at-judge1', f: atF({ stage: { kind: 'at', judge: 1 }, setLeft: 3 }), since: 2500 },
  { name: 'at-gap', f: atF({ gapLeft: 4 }) },
  { name: 'at-cont', f: atF({ set: 3, setLeft: 50 }), ev: [A(400, { kind: 'cont', set: 3, hold: 0 })] },
  { name: 'limit', f: atF({}), ev: [A(400, { kind: 'limit', screen: null })] },
  ...['odd', 'even', 'high', 'ge2', 'ge5'].map((id) => ({ name: `end-${id}`, f: { end: { id, name: id, sets: 1, games: 50, net: 98 } } })),
  { name: 'end-default', f: { end: { id: 'default', name: 'いつもの坑夫たち', sets: 3, games: 163, net: 466 } } },
  { name: 'end-ge4', f: { end: { id: 'ge4', name: '金のトロッコ', sets: 3, games: 163, net: 466 } } },
  { name: 'end-six', f: { end: { id: 'six', name: '紅玉の王冠', sets: 3, games: 163, net: 466 } } },
];

const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
if (params.has('perf')) {
  // throughput of the LCD alone: 600 frames of the AT screen (perf=title: of a full-screen announcement)
  // into its render target, one sync at the end
  const s = new LcdScreen(theme);
  const f = frame({ stage: { kind: 'at', judge: 0 }, set: 2, setLeft: 37, net: 212, nav: [2, 3, 1] });
  const px = new Uint8Array(4);
  for (let i = 0; i < 30; i++) (s.update(1000 + i * 16, f), s.render(renderer));
  renderer.readRenderTargetPixels(s.target, 640, 443, 1, 1, px);
  const t0 = performance.now();
  for (let i = 0; i < 600; i++) {
    if (params.get('perf') === 'title' && i % 200 === 0) s.settle(2000 + i * 16, after({ kind: 'preWin', target: 'direct', hold: 0 }));
    s.update(2000 + i * 16, f);
    s.render(renderer);
  }
  renderer.readRenderTargetPixels(s.target, 640, 443, 1, 1, px);
  const gl = renderer.getContext();
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  (window as unknown as { __perf: unknown }).__perf = { gpu: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : '?', msPerFrame: (performance.now() - t0) / 600 };
}
renderer.setSize(LCD_W, LCD_H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
// the finished picture, as the cabinet shows it
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ toneMapped: false }));
const flat = new THREE.Scene();
flat.add(sheet);
const show = (scr: LcdScreen) => {
  scr.render(renderer);
  sheet.material.map = scr.target.texture;
  sheet.material.needsUpdate = true;
  renderer.setRenderTarget(null);
  renderer.render(flat, new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1));
};
const root = document.getElementById('root')!;
for (const c of params.has('perf') ? [] : CASES) {
  if (only !== null && c.name !== only) continue;
  const scr = new LcdScreen(theme);
  const cueLog: string[] = [];
  scr.onCue = (cue) => cueLog.push(JSON.stringify(cue));
  const f = frame(c.f);
  const evs = [...(c.ev ?? [])].sort((a, b) => b[0] - a[0]);
  // step through time so that effects that start on a frame (sparks) are born as they would be live
  const start = T - Math.max(c.since ?? 0, evs.length ? evs[0][0] : 0, 16);
  let ei = 0;
  for (let t = start; t <= T; t += 16) {
    while (ei < evs.length && T - evs[ei][0] <= t) evs[ei++][1](scr, T - evs[ei - 1][0]);
    scr.update(t, f);
  }
  scr.update(T, f);
  show(scr);
  if (params.has('motion') && c.name === 'normal') {
    // Advance the same scene between samples so distance carries over across bay boundaries.
    for (let step = 1; step <= 30; step++) {
      scr.update(T + step * 100, f);
      if (step % 5) continue;
      show(scr);
      const sample = document.createElement('canvas');
      sample.width = LCD_W;
      sample.height = LCD_H;
      sample.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
      const frame = document.createElement('figure');
      frame.dataset.name = 'motion-' + step * 100;
      frame.append(sample);
      root.append(frame);
    }
    continue;
  }
  const out = document.createElement('canvas');
  out.width = LCD_W;
  out.height = LCD_H;
  out.getContext('2d')!.drawImage(renderer.domElement, 0, 0);
  const fig = document.createElement('figure');
  fig.dataset.name = c.name;
  fig.dataset.cues = cueLog.join(' ');
  const cap = document.createElement('figcaption');
  cap.textContent = c.name;
  out.style.width = '640px';
  fig.append(out, cap);
  root.append(fig);
}
/** frames of a case as JPEG data URLs, from its first event on and for `ms` after its shot */
async function clip(name: string, ms: number, fps: number): Promise<string[]> {
  const c = CASES.find((x) => x.name === name)!;
  const scr = new LcdScreen(theme);
  const f = frame(c.f);
  const evs = [...(c.ev ?? [])].sort((a, b) => b[0] - a[0]);
  const start = T - Math.max(c.since ?? 0, evs.length ? evs[0][0] : 0, 16);
  const out: string[] = [];
  let ei = 0;
  let next = start;
  for (let t = start; t <= T + ms; t += 1000 / 60) {
    while (ei < evs.length && T - evs[ei][0] <= t) evs[ei++][1](scr, t);
    scr.update(t, f);
    if (t < next - 1) continue;
    next += 1000 / fps;
    show(scr);
    out.push(renderer.domElement.toDataURL('image/jpeg', 0.92));
  }
  return out;
}
/** the pause before a result must not give it away: how many bytes of the screen differ between a win and a loss while it lasts */
function same(): Record<string, number> {
  const HOLD = 1500;
  const rush = { stage: pre('rush', 1, 3, 3) };
  const pairs: [string, Partial<LcdFrame>, Outcome, Outcome][] = [
    ['前兆', rush, { kind: 'preWin', target: 'direct', hold: HOLD }, { kind: 'preFail', quiet: false, hold: HOLD }],
    ['CZ', { stage: { kind: 'cz', left: 1, games: 10 }, czLeft: 1 }, { kind: 'czWin', hold: HOLD }, { kind: 'czFail', hold: HOLD } as Outcome],
    ['継続', atF({ stage: { kind: 'at', judge: 3 }, setLeft: 1 }), { kind: 'cont', set: 3, hold: HOLD }, { kind: 'end', hold: HOLD } as Outcome],
  ];
  const shots = (f: Partial<LcdFrame>, o: Outcome) => {
    const scr = new LcdScreen(theme);
    const out: Uint8Array[] = [];
    for (let t = T - 400; t < T + HOLD; t += 1000 / 60) {
      if (t >= T && t < T + 1000 / 60) scr.settle(t, after(o));
      scr.update(t, frame(f));
      if (Math.round((t - T) / (1000 / 60)) % 6) continue;
      scr.render(renderer);
      const px = new Uint8Array(LCD_W * LCD_H * 4);
      renderer.readRenderTargetPixels(scr.target, 0, 0, LCD_W, LCD_H, px);
      out.push(px);
    }
    return out;
  };
  return Object.fromEntries(pairs.map(([name, f, win, loss]) => {
    const [a, b] = [shots(f, win), shots(f, loss)];
    return [name, a.reduce((n, px, i) => n + px.reduce((m, v, k) => m + (v === b[i][k] ? 0 : 1), 0), 0)];
  }));
}
Object.assign(window, { __ready: true, __clip: clip, __same: same });
