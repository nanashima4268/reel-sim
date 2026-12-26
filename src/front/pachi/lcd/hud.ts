import * as T from 'three';
import { FIGURES, type Spin } from '../../../engine/pachi/show.ts';
import { VISIT } from './crew.ts';
import { HUES } from './ornament.ts';

/** The furniture of the screen: the name of the place, and the small figures in the corner that show the same draw. */

/** Our own lettering for the places' names, cut like steel: strokes as points on a square of 100, y down, with their widths */
type Stroke = [kind: 'h' | 'v' | 's' | 'd', ...points: number[]];
const box = (a: number, b: number, c: number, d: number): Stroke[] => [['v', a, b, a, d + 2], ['h', a, b, c, b], ['v', c, b, c, d + 2], ['h', a, d, c, d]];
const KANJI: Record<string, Stroke[]> = {
  極: [['h', 3, 28, 41, 28], ['v', 22, 5, 22, 96], ['s', 21, 32, 14, 54, 2, 70], ['d', 25, 40, 39, 58], ['h', 44, 12, 97, 12], ['s', 74, 12, 70, 24, 64, 34], ['h', 64, 34, 78, 34], ['v', 72, 34, 72, 76, 62, 71], ...box(45, 42, 59, 64), ['h', 79, 38, 96, 38], ['s', 94, 38, 89, 60, 75, 77], ['d', 80, 48, 98, 77], ['h', 41, 89, 99, 89]],
  夜: [['d', 48, 1, 53, 14], ['h', 4, 19, 96, 19], ['s', 33, 21, 22, 44, 4, 62], ['v', 24, 42, 24, 97], ['s', 60, 23, 52, 42, 37, 60], ['h', 54, 37, 88, 37], ['s', 87, 37, 74, 70, 36, 97], ['d', 58, 50, 68, 62], ['d', 50, 57, 72, 80, 98, 96]],
  薄: [['h', 4, 14, 96, 14], ['v', 33, 3, 33, 25], ['v', 67, 3, 67, 25], ['d', 7, 31, 19, 41], ['d', 3, 50, 15, 60], ['s', 21, 68, 13, 84, 4, 97], ['h', 27, 36, 97, 36], ['d', 83, 25, 93, 33], ['v', 61, 26, 61, 70], ...box(36, 46, 88, 68), ['h', 36, 57, 88, 57], ['h', 26, 79, 98, 79], ['v', 79, 70, 79, 97, 67, 92], ['d', 41, 83, 53, 93]],
  明: [...box(7, 16, 38, 80), ['h', 7, 48, 38, 48], ['s', 55, 9, 55, 60, 42, 97], ['h', 55, 9, 91, 9], ['v', 91, 9, 91, 95, 78, 89], ['h', 55, 34, 91, 34], ['h', 55, 58, 91, 58]],
  吹: [...box(4, 28, 34, 74), ['s', 59, 4, 53, 26, 42, 42], ['h', 54, 24, 96, 24], ['s', 96, 24, 92, 36, 84, 46], ['s', 70, 36, 65, 68, 40, 97], ['d', 68, 60, 80, 80, 99, 97]],
  雪: [['h', 12, 6, 89, 6], ['s', 9, 20, 8, 32, 3, 43], ['h', 9, 21, 95, 21], ['s', 95, 21, 92, 31, 85, 40], ['v', 50, 6, 50, 52], ['d', 21, 30, 39, 34], ['d', 21, 42, 39, 46], ['d', 61, 30, 79, 34], ['d', 61, 42, 79, 46], ['h', 15, 60, 87, 60], ['v', 86, 60, 86, 97], ['h', 21, 76, 86, 76], ['h', 11, 93, 86, 93]],
  月: [['s', 27, 6, 27, 60, 9, 97], ['h', 27, 6, 83, 6], ['v', 83, 6, 83, 95, 68, 88], ['h', 27, 34, 83, 34], ['h', 27, 60, 83, 60]],
  全: [['s', 50, 2, 36, 26, 3, 45], ['d', 50, 4, 68, 24, 98, 42], ['h', 22, 47, 79, 47], ['h', 25, 68, 76, 68], ['v', 50, 47, 50, 92], ['h', 7, 92, 94, 92]],
  速: [['d', 8, 8, 22, 22], ['h', 3, 42, 23, 42], ['v', 21, 42, 21, 76], ['s', 21, 74, 14, 86, 3, 95], ['d', 20, 80, 48, 92, 98, 95], ['h', 33, 16, 96, 16], ['v', 65, 2, 65, 84], ...box(42, 30, 88, 52), ['s', 60, 54, 50, 68, 32, 79], ['d', 69, 54, 80, 66, 97, 77]],
  光: [['v', 50, 2, 50, 44], ['d', 19, 10, 33, 34], ['s', 83, 8, 77, 22, 66, 35], ['h', 4, 45, 96, 45], ['s', 37, 46, 34, 72, 6, 97], ['v', 62, 46, 62, 88, 72, 94, 94, 94, 96, 74]],
};
const NAMES: [string, string, string, string][] = [['極夜', 'POLAR NIGHT', '#38c8ff', '#0b2f86'], ['薄明', 'NOON TWILIGHT', '#ff9a4a', '#6a2a8c'], ['吹雪', 'WHITE GALE', '#7fe8e0', '#0d5a70'], ['月光', 'MOONLIT SEA', '#c8dcff', '#28409c'], ['全速', 'FULL AHEAD', '#ffb04a', '#a81c08']];

function trace(g: CanvasRenderingContext2D, name: string, x0: number, y0: number, size: number, fat: number) {
  const k = size / 100;
  for (const [i, ch] of [...name].entries()) for (const [kind, ...pts] of KANJI[ch]) {
    const p: [number, number][] = [];
    for (let j = 0; j < pts.length; j += 2) p.push([x0 + (i * 104 + pts[j]) * k, y0 + pts[j + 1] * k]);
    // a sweep is a curve
    const line: [number, number][] = [];
    if (kind === 's' && p.length === 3) for (let t = 0; t <= 8; t++) { const u = t / 8, v = 1 - u; line.push([v * v * p[0][0] + 2 * u * v * p[1][0] + u * u * p[2][0], v * v * p[0][1] + 2 * u * v * p[1][1] + u * u * p[2][1]]); }
    else line.push(...p);
    const n = line.length;
    const thin = { 極: 0.66, 薄: 0.66, 速: 0.76, 雪: 0.76, 夜: 0.84 }[ch] ?? 1;
    const width = (j: number) => {
      const u = j / (n - 1);
      return (kind === 'h' ? 7 + 3 * u : kind === 'v' ? 13.5 : kind === 's' ? 13 - 11 * u : 4 + 10 * Math.min(1, u * 1.4)) * k * 0.5 * thin + fat;
    };
    const left: [number, number][] = [], right: [number, number][] = [];
    line.forEach(([x, y], j) => {
      const a = line[Math.max(0, j - 1)], b = line[Math.min(n - 1, j + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [nx, ny] = [-(b[1] - a[1]) / l, (b[0] - a[0]) / l], w = kind === 'v' && j === n - 1 && n > 2 ? 0.8 * k + fat : width(j);
      left.push([x + nx * w, y + ny * w]), right.unshift([x - nx * w, y - ny * w]);
    });
    if (kind === 'h') {
      // the end of a level stroke is a wedge, as cut with a chisel
      const [x, y] = line[n - 1];
      right.splice(0, 1, [x + 3 * k + fat, y - 1 * k], [x - 3 * k, y - 10 * k - fat], [x - 12 * k, y - 4 * k - fat]);
    }
    g.beginPath();
    [...left, ...right].forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.closePath();
    g.fill();
  }
}

const W = 1024, H = 1248, PLATE = [512, 208], CELL = [104, 128];
function sheet() {
  const c = Object.assign(document.createElement('canvas'), { width: W, height: H });
  const g = c.getContext('2d')!;
  NAMES.forEach(([name, latin, light, dark], i) => {
    g.save();
    g.translate((i % 2) * PLATE[0], i < 4 ? Math.floor(i / 2) * PLATE[1] : 1034);
    // the plate: a slanted blade of dark glass in a steel edge, brighter to its left
    const blade = (o: number) => { g.beginPath(); g.moveTo(34 - o, 150 + o), g.lineTo(62 - o * 0.6, 62 - o), g.lineTo(492 + o * 2.2, 62 - o), g.lineTo(440 + o, 150 + o), g.closePath(); };
    g.shadowColor = 'rgba(0,8,30,.8)', g.shadowBlur = 14;
    blade(7), (g.fillStyle = '#eaf2fb'), g.fill();
    g.shadowBlur = 0;
    const s = g.createLinearGradient(0, 52, 0, 160);
    for (const [k, col] of [[0, '#ffffff'], [0.3, '#93a9c6'], [0.5, '#2a3d5e'], [0.56, '#d6e4f4'], [1, '#6f86a8']] as const) s.addColorStop(k, col);
    blade(6), (g.fillStyle = s), g.fill();
    blade(1.5), (g.fillStyle = '#050d22'), g.fill();
    const f = g.createLinearGradient(30, 0, 480, 0);
    f.addColorStop(0, light), f.addColorStop(0.35, dark), f.addColorStop(1, '#050d22');
    blade(-2), (g.fillStyle = f), g.fill();
    g.save(), blade(-2), g.clip();
    g.fillStyle = 'rgba(255,255,255,.14)', g.fillRect(0, 60, 512, 38);
    g.globalAlpha = 0.25, (g.fillStyle = light);
    for (let k = 0; k < 9; k++) g.beginPath(), g.moveTo(300 + k * 24, 152), g.lineTo(326 + k * 24, 60), g.lineTo(334 + k * 24, 60), g.lineTo(308 + k * 24, 152), g.fill();
    g.restore();
    // the name, larger than the plate: dark edge, white edge, a metal face with a horizon in it
    g.save();
    g.transform(1, 0, -0.12, 1, 34, 14);
    const draw = (fat: number, style: string | CanvasGradient, dx = 0, dy = 0) => { g.fillStyle = style; trace(g, name, 26 + dx, 8 + dy, 134, fat); };
    g.shadowColor = light, g.shadowBlur = 20;
    draw(8, '#04102c');
    g.shadowBlur = 0;
    draw(8, '#04102c', 3, 4);
    draw(3.6, '#f4faff');
    draw(1.4, dark);
    const m = g.createLinearGradient(0, 8, 0, 146);
    for (const [k, col] of [[0, '#ffffff'], [0.34, '#f2f8ff'], [0.50, light], [0.53, dark], [0.62, light], [0.86, '#ffffff'], [1, light]] as const) m.addColorStop(k, col);
    draw(0.2, m);
    g.restore();
    g.font = 'italic 700 27px Gauge, sans-serif';
    g.letterSpacing = '3px';
    g.lineJoin = 'round';
    g.lineWidth = 6, (g.strokeStyle = '#04102c'), g.strokeText(latin, 322 - latin.length * 2, 139, 150);
    g.fillStyle = '#ffffff', g.fillText(latin, 322 - latin.length * 2, 139, 150);
    g.restore();
  });
  // the small figures: steel digits of our own forms, filled with the figure's colour
  const seg: Record<number, number[]> = { 1: [40, 8, 58, 8, 58, 104], 2: [16, 26, 30, 12, 72, 12, 84, 26, 84, 46, 20, 100, 86, 100], 3: [16, 12, 84, 12, 52, 48, 72, 48, 86, 62, 86, 86, 70, 102, 28, 102, 14, 88], 4: [72, 104, 72, 10, 58, 10, 14, 74, 92, 74], 5: [82, 12, 24, 12, 20, 52, 68, 48, 86, 64, 86, 86, 70, 102, 28, 102, 14, 90], 6: [78, 14, 40, 14, 16, 46, 16, 88, 30, 102, 70, 102, 84, 88, 84, 66, 70, 54, 24, 58], 7: [14, 12, 86, 12, 44, 104], 8: [50, 54, 28, 54, 18, 42, 18, 24, 30, 12, 70, 12, 82, 24, 82, 42, 72, 54, 50, 54, 26, 54, 14, 68, 14, 88, 28, 102, 72, 102, 86, 88, 86, 68, 74, 54, 50, 54] };
  for (let n = 1; n <= FIGURES; n++) {
    g.save();
    g.translate((n - 1) * CELL[0] + 2, 424);
    g.transform(1, 0, -0.10, 1, 6, 6);
    g.lineJoin = 'miter', g.lineCap = 'butt';
    const path = () => { g.beginPath(); for (let i = 0; i < seg[n].length; i += 2) i ? g.lineTo(seg[n][i], seg[n][i + 1]) : g.moveTo(seg[n][i], seg[n][i + 1]); };
    const [deep, bright] = HUES[n - 1].map((h) => '#' + h.getHexString());
    const m = g.createLinearGradient(0, 8, 0, 106);
    for (const [k, col] of [[0, '#ffffff'], [0.42, '#a9bdd6'], [0.5, '#3a4d6e'], [0.6, '#f4f9ff'], [1, '#8ea5c2']] as const) m.addColorStop(k, col);
    const f = g.createLinearGradient(0, 8, 0, 106);
    f.addColorStop(0, bright), f.addColorStop(0.5, deep), f.addColorStop(1, bright);
    for (const [w, col] of [[30, '#04102c'], [25, m], [15, '#04102c'], [12, f]] as const) path(), (g.lineWidth = w), (g.strokeStyle = col), g.stroke();
    g.restore();
  }
  // their tray
  g.save();
  g.translate(0, 560);
  const tray = (o: number) => { g.beginPath(); g.moveTo(40 - o, 22 - o), g.lineTo(400 + o, 22 - o), g.lineTo(424 + o * 1.4, 70), g.lineTo(400 + o, 118 + o), g.lineTo(40 - o, 118 + o), g.lineTo(16 - o * 1.4, 70), g.closePath(); };
  g.shadowColor = 'rgba(0,8,30,.9)', g.shadowBlur = 12;
  const m = g.createLinearGradient(0, 14, 0, 126);
  for (const [k, col] of [[0, '#ffffff'], [0.35, '#8298b6'], [0.5, '#22344f'], [0.58, '#c8d8ea'], [1, '#5d7393']] as const) m.addColorStop(k, col);
  tray(7), (g.fillStyle = m), g.fill();
  g.shadowBlur = 0;
  const f = g.createLinearGradient(0, 22, 0, 118);
  f.addColorStop(0, '#030a1c'), f.addColorStop(0.7, '#0d2a56'), f.addColorStop(1, '#1d5a94');
  tray(0), (g.fillStyle = f), g.fill();
  g.strokeStyle = 'rgba(140,210,255,.55)', g.lineWidth = 2;
  for (const x of [163, 277]) g.beginPath(), g.moveTo(x, 34), g.lineTo(x, 106), g.stroke();
  g.fillStyle = '#ff8a2a';
  for (const x of [20, 420]) g.beginPath(), g.moveTo(x, 62), g.lineTo(x + 6, 70), g.lineTo(x, 78), g.lineTo(x - 6, 70), g.fill();
  g.restore();
  // the course: a tape of ticks and letters that goes round, and the window it passes behind
  g.fillStyle = '#06142c', g.fillRect(0, 720, W, 64);
  const fade = g.createLinearGradient(0, 720, 0, 784);
  fade.addColorStop(0, 'rgba(90,190,255,.30)'), fade.addColorStop(0.5, 'rgba(90,190,255,.05)'), fade.addColorStop(1, 'rgba(90,190,255,.22)');
  g.fillStyle = fade, g.fillRect(0, 720, W, 64);
  g.textAlign = 'center', (g.font = '700 38px Gauge, sans-serif');
  for (let k = 0; k < 64; k++) {
    const x = k * 16 + 8, big = k % 8 === 4;
    g.fillStyle = big ? '#ffb04a' : '#bfe6ff';
    g.fillRect(x - (big ? 2 : 1), 720, big ? 4 : 2, big ? 0 : k % 4 === 0 ? 24 : 14);
    if (big) g.fillText(['N', '45', 'E', '135', 'S', '225', 'W', '315'][(k - 4) / 8], x, 767);
  }
  g.save();
  g.translate(0, 800);
  const win = (o: number) => { g.beginPath(); g.moveTo(24 - o, 14 - o), g.lineTo(424 + o, 14 - o), g.lineTo(408 + o * 0.6, 78 + o), g.lineTo(40 - o * 0.6, 78 + o), g.closePath(); };
  g.shadowColor = 'rgba(0,8,30,.9)', g.shadowBlur = 10;
  const b = g.createLinearGradient(0, 6, 0, 86);
  for (const [k, col] of [[0, '#ffffff'], [0.4, '#8298b6'], [0.52, '#22344f'], [0.6, '#c8d8ea'], [1, '#5d7393']] as const) b.addColorStop(k, col);
  win(7), (g.fillStyle = b), g.fill();
  g.shadowBlur = 0, (g.globalCompositeOperation = 'destination-out'), win(0), g.fill();
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = '#ff8a2a', g.beginPath(), g.moveTo(212, 2), g.lineTo(236, 2), g.lineTo(224, 24), g.fill();
  g.restore();
  // a soft spot
  const r = g.createRadialGradient(960, 960, 0, 960, 960, 60);
  r.addColorStop(0, 'rgba(255,255,255,1)'), r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r, g.fillRect(896, 896, 128, 128);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  t.wrapS = T.RepeatWrapping;
  return t;
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
/** quads: the name, the one before it, the tray, three small figures, three passing ones, the course and its window */
const QUADS = 11;

export class Hud {
  readonly mesh: T.Mesh;
  private readonly pos = new Float32Array(QUADS * 12);
  private readonly uv = new Float32Array(QUADS * 8);
  private readonly tone = new Float32Array(QUADS * 16);
  private readonly map: T.IUniform = { value: new T.Texture() };
  private stage = 0;
  private last = 0;
  private since = -1e9;

  constructor(shared: Record<string, T.IUniform>) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.BufferAttribute(this.pos, 3).setUsage(T.DynamicDrawUsage));
    g.setAttribute('uv', new T.BufferAttribute(this.uv, 2).setUsage(T.DynamicDrawUsage));
    g.setAttribute('tone', new T.BufferAttribute(this.tone, 4).setUsage(T.DynamicDrawUsage));
    g.setIndex(Array.from({ length: QUADS }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat());
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { map: this.map, time: shared.time }, transparent: true, depthTest: false, depthWrite: false,
      vertexShader: 'attribute vec4 tone; varying vec2 vUv; varying vec4 vT; varying vec2 vAt; void main() { vUv = uv; vT = tone; vAt = position.xy; gl_Position = projectionMatrix * vec4(position.xy, -4.75, 1.0); }',
      // a light passes over the steel now and then
      fragmentShader: 'varying vec2 vUv, vAt; varying vec4 vT; uniform sampler2D map; uniform float time; void main() { vec4 c = texture2D(map, vUv); float s = step(0.02, vT.r) * exp(-pow((vAt.x + vAt.y * 0.5 - mod(time * 1.4, 9.0) + 2.6) * 9.0, 2.0)); gl_FragColor = vec4(c.rgb * vT.rgb + vec3(0.8, 0.9, 1.0) * s * 0.6, c.a * vT.a);\n#include <colorspace_fragment>\n}',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 60;
  }

  /** a soft shadow behind the figures, so that they stand clear of any sky */
  shade(places: [number, number, number][], sizes: number[]) {
    const g = new T.BufferGeometry();
    const p: number[] = [], uv: number[] = [], tone: number[] = [], idx: number[] = [];
    [...places.map(([x, y], i) => [x, y - 0.02, 0.95 * sizes[i], 1.12 * sizes[i], 0.62]), [0, -1.12, 1.9, 0.42, 0.55]].forEach(([x, y, w, h, a], i) => {
      p.push(x - w, y - h, 0, x + w, y - h, 0, x + w, y + h, 0, x - w, y + h, 0);
      uv.push(900 / W, 1 - 1020 / H, 1020 / W, 1 - 1020 / H, 1020 / W, 1 - 900 / H, 900 / W, 1 - 900 / H);
      for (let k = 0; k < 4; k++) tone.push(0, 0.004, 0.02, a);
      idx.push(...[0, 1, 2, 0, 2, 3].map((k) => i * 4 + k));
    });
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
    g.setAttribute('tone', new T.Float32BufferAttribute(tone, 4));
    g.setIndex(idx);
    const m = new T.Mesh(g, this.mesh.material);
    m.frustumCulled = false;
    return m;
  }
  /** draws the sheet once the typeface of its small letters is there */
  async load() {
    await document.fonts.load('700 27px Gauge', 'N').catch(() => undefined);
    this.map.value = sheet();
  }
  /** the ship has come to another place */
  arrive(stage: number, now: number) {
    this.last = this.stage;
    this.stage = stage;
    this.since = now;
  }

  private quad(i: number, x: number, y: number, w: number, h: number, u: [number, number, number, number], a: number, k = 1, slant = 0) {
    this.pos.set([x - w / 2 - slant, y - h / 2, 0, x + w / 2 - slant, y - h / 2, 0, x + w / 2 + slant, y + h / 2, 0, x - w / 2 + slant, y + h / 2, 0], i * 12);
    const [u0, v0, u1, v1] = [u[0] / W, 1 - (u[1] + u[3]) / H, (u[0] + u[2]) / W, 1 - u[1] / H];
    this.uv.set([u0, v0, u1, v0, u1, v1, u0, v1], i * 8);
    for (let j = 0; j < 4; j++) this.tone.set([k, k, k, a], i * 16 + j * 4);
  }

  update(now: number, spin: Spin, t: number, from: [number, number, number], running: boolean, calm: boolean, cover = 0) {
    const plate = (s: number): [number, number, number, number] => [(s % 2) * PLATE[0], s < 4 ? Math.floor(s / 2) * PLATE[1] : 1034, PLATE[0], PLATE[1]];
    // the name of a new place lands large beside the captain, shrinking to its size, and goes up to its corner when she leaves
    const age = calm ? 1e9 : now - this.since, gone = clamp(age / 260);
    const land = clamp((age - 200) / 190), home = clamp((age - VISIT.leave + 60) / 420), move = home * home * (3 - 2 * home);
    const corner = [-1.02, 0.70], stage = [0.30, 0.50];
    const big = 1.95 * (1 + 0.75 * (1 - land) ** 3) * (1 - 0.03 * clamp((age - 390) / 1400)), size = big + (1 - big) * move;
    const [x, y] = [0, 1].map((k) => stage[k] + (corner[k] - stage[k]) * move);
    const w = 0.80, h = (w * PLATE[1]) / PLATE[0];
    this.quad(0, x, y + 0.10 * Math.sin(move * Math.PI), w * size, h * size, plate(this.stage), clamp(land * 1.6) * (1 - cover), 1 + 1.3 * (1 - land) + 0.5 * Math.exp(-Math.max(0, age - 390) / 140));
    this.quad(1, corner[0] - 0.7 * gone * gone, corner[1], w, h, plate(this.last), (1 - gone) * (1 - cover));
    // the small figures run and stop with the large ones, never before them
    const tx = 1.13, ty = 0.70, k = 0.00118;
    this.quad(2, tx, ty, 440 * k, 140 * k, [0, 560, 440, 140], 1);
    for (let i = 0; i < 3; i++) {
      const rolls = running && t < spin.stops[i];
      const at = tx + (i - 1) * 116 * k, step = t / 70 + i * 0.4, f = rolls ? 1 + (Math.floor(step) % FIGURES) : spin.figures[i], place = step % 1;
      const cell = (n: number): [number, number, number, number] => [(n - 1) * CELL[0], 424, CELL[0], CELL[1]];
      const pop = calm ? 0 : Math.sin(clamp((t - spin.stops[i]) / 160) * Math.PI) * 0.18;
      if (rolls && t < 60) this.quad(3 + i, at, ty, CELL[0] * k * 0.86, CELL[1] * k * 0.86, cell(from[i]), 1);
      else this.quad(3 + i, at, ty + (rolls ? 0.045 - 0.09 * place : 0), CELL[0] * k * 0.86 * (1 + pop), CELL[1] * k * 0.86 * (1 + pop) * (rolls ? 1.25 : 1), cell(f), rolls ? 0.55 : 1);
      this.quad(6 + i, at, ty - 0.045 - 0.0 * place, CELL[0] * k * 0.86, CELL[1] * k * 1.2, cell(1 + (f % FIGURES)), rolls ? 0.3 : 0);
    }
    // the course wanders with the ship; it says nothing of the draw
    const c = calm ? 0.1 : 0.10 + 0.045 * Math.sin(now / 9000) + 0.02 * Math.sin(now / 3700);
    const cx = 0.52, cy = -1.0, s = 0.00118;
    this.quad(9, cx, cy, 392 * s, 64 * s, [c * W, 720, 392, 64], 1);
    this.quad(10, cx, cy, 448 * s, 92 * s, [0, 800, 448, 92], 1);
    for (const n of ['position', 'uv', 'tone']) this.mesh.geometry.attributes[n].needsUpdate = true;
  }
}
