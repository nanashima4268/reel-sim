import * as T from 'three';
import { FIGURES, type Spin } from '../../../engine/pachi/show.ts';
import { dice } from '../ice.ts';
import type { Baked } from './bake.ts';
import { Change } from './change.ts';
import { Hud } from './hud.ts';
import { digit, HUES, ornament } from './ornament.ts';
import { at, Parts } from './parts.ts';
import { Sparks } from './sparks.ts';
import type { Air } from './stages.ts';

/** cut faces of a stone: flat triangles of all directions (red, green), each with a light running across it (blue) */
function facets() {
  const N = 512, K = 7, S = N / K;
  const c = Object.assign(document.createElement('canvas'), { width: N, height: N });
  const g = c.getContext('2d')!;
  const rnd = dice(64);
  const off = Array.from({ length: K * K }, () => [(rnd() - 0.5) * 0.72, (rnd() - 0.5) * 0.72]);
  const point = (i: number, j: number) => {
    const o = off[(((j % K) + K) % K) * K + (((i % K) + K) % K)];
    return [(i + o[0] + 0.5) * S, (j + o[1] + 0.5) * S];
  };
  const rows = Array.from({ length: K * K * 2 }, () => [rnd(), rnd(), rnd(), rnd()]);
  for (let j = -1; j <= K; j++) for (let i = -1; i <= K; i++) for (const half of [0, 1]) {
    const q = half ? [point(i + 1, j), point(i + 1, j + 1), point(i, j + 1)] : [point(i, j), point(i + 1, j), point(i, j + 1)];
    const r = rows[((((j % K) + K) % K) * K + (((i % K) + K) % K)) * 2 + half];
    const a = r[0] * 6.28318, tilt = 40 + r[1] * 80;
    const [x, y] = [Math.round(128 + Math.cos(a) * tilt), Math.round(128 + Math.sin(a) * tilt)];
    const m = q.reduce((s, p) => [s[0] + p[0] / 3, s[1] + p[1] / 3], [0, 0]);
    const f = g.createLinearGradient(m[0] - Math.cos(a) * S * 0.6, m[1] - Math.sin(a) * S * 0.6, m[0] + Math.cos(a) * S * 0.6, m[1] + Math.sin(a) * S * 0.6);
    const [lo, hi] = [r[2] ** 1.6 * 150, r[2] ** 0.8 * 205 + r[3] * 50];
    f.addColorStop(0, `rgb(${x},${y},${Math.round(lo)})`);
    f.addColorStop(1, `rgb(${x},${y},${Math.round(hi)})`);
    g.fillStyle = g.strokeStyle = f;
    g.lineWidth = 0.8;
    g.beginPath();
    q.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath(), g.fill(), g.stroke();
  }
  // the edges between the faces catch the light
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(0,0,255,.5)';
  g.lineWidth = 1.6;
  for (let j = -1; j <= K; j++) for (let i = -1; i <= K; i++) {
    const [a, b, d] = [point(i, j), point(i + 1, j), point(i, j + 1)];
    g.beginPath(), g.moveTo(b[0], b[1]), g.lineTo(a[0], a[1]), g.lineTo(d[0], d[1]), g.lineTo(b[0], b[1]), g.stroke();
  }
  const t = new T.CanvasTexture(c);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}

const MIRROR = /* glsl */ `
  vec3 mirrored(vec3 R, float blur) { return textureLod(room, vec2(atan(R.z, R.x) * 0.1591549 + 0.5, R.y * 0.5 + 0.5), blur).rgb; }`;
type Uniforms = Record<string, T.IUniform>;

/** steel, brass, ice and lamps of the figures and of the shelf: one program, told apart by their vertices */
function metal(u: Uniforms) {
  return new T.ShaderMaterial({
    uniforms: u, transparent: true,
    vertexShader: /* glsl */ `
      attribute vec3 tint; attribute vec4 stuff; uniform float spread, spin, behind;
      varying vec3 vP, vW, vN, vTint; varying vec4 vStuff; varying vec2 vWing;
      void main() {
        vWing = uv.x > 2.0 && uv.x < 5.0 ? vec2(uv.x - 3.0, uv.y) : vec2(-1.0);
        vec3 p = position, n = normal;
        if (uv.x > 5.0) {
          float s = sin(spin), c = cos(spin); mat2 m = mat2(c, s, -s, c);
          p.xy = m * (p.xy - vec2(0.0, 0.06)) + vec2(0.0, 0.06); n.xy = m * n.xy;
        } else if (uv.x > 2.0) {
          // wings open from their roots
          float side = sign(p.x), a = (1.0 - spread) * -1.25 * side, s = sin(-a), c = cos(a); mat2 m = mat2(c, s, -s, c);
          vec2 root = vec2(0.30 * side, -0.30);
          p.xy = m * (p.xy - root) * (0.45 + 0.55 * spread) + root; n.xy = m * n.xy;
        }
        vP = p; vTint = tint; vStuff = stuff;
        vec4 w = modelMatrix * vec4(p, 1.0);
        vW = w.xyz; vN = mat3(modelMatrix) * n;
        gl_Position = projectionMatrix * viewMatrix * w;
        gl_Position.z += behind * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vW, vN, vTint; varying vec4 vStuff; varying vec2 vWing;
      uniform sampler2D room, noise, facet; uniform vec3 deep1, bright, air; uniform float fade, sweep, time;
      ${MIRROR}
      void main() {
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        if (dot(N, V) < 0.0) N = -N;
        float shine = vStuff.x, brush = texture2D(noise, vec2(vP.x * 0.16 + vP.y * 0.16, (vP.y - vP.x) * 2.3)).r;
        vec3 R = reflect(-V, N + vec3(0.0, (brush - 0.5) * 0.10 * shine, 0.0));
        // near things: the mirrored room shifts along the part
        R = normalize(R + vec3(vP.x * 0.32, vP.y * 0.30, 0.0));
        // a level face shows the lamps in bands, as brushed plate does
        R.y = mix(R.y, 0.30 + 0.42 * sin(vP.y * 11.0 + 0.9) + (brush - 0.5) * 0.3, smoothstep(0.985, 0.998, N.z) * step(0.0, 0.35 - abs(vP.z)) * step(vP.y, -0.70));
        vec3 m = mirrored(R, 4.0 - 3.6 * shine);
        vec3 hue = mix(vTint, vTint * bright * 1.3, vStuff.w);
        vec3 o; float clear1 = 1.0;
        if (vStuff.z > 0.5) {
          // ice: what is behind it bent, its own light, a sharp mirror on top
          if (vStuff.z < 0.9) {
            // a globe: the light gathers at its far side, a window stands on it, the rim is bright
            float nv = max(0.0, dot(N, V)), rimmed = pow(1.0 - nv, 2.2);
            float pool = pow(max(0.0, dot(N, normalize(vec3(0.25, -0.75, 0.55)))), 2.5);
            float ice1 = texture2D(facet, vP.xy * 5.0 + V.xy * 0.5).b;
            o = mix(deep1 * 0.35, bright, 0.10 + 0.75 * pool + 0.25 * ice1 * nv) + bright * rimmed * 0.55 + vec3(0.75, 0.92, 1.0) * pow(rimmed, 2.0) * 0.6;
            vec2 s = N.xy * mat2(0.94, -0.34, 0.34, 0.94) + vec2(0.0, 0.03);
            float star = exp(-abs(s.x) * 15.0) * max(0.0, 1.0 - abs(s.y) * 1.45) + exp(-abs(s.y) * 19.0) * max(0.0, 1.0 - abs(s.x) * 1.9) + 1.2 * exp(-dot(s, s) * 34.0);
            o += mix(bright, vec3(1.0), clamp(star, 0.0, 1.0)) * star * step(0.0, N.z) * (0.80 + 0.20 * sin(time * 2.1 + vW.x * 9.0));
            vec2 pane = (N.xy - vec2(-0.36, 0.46)) * mat2(0.8, 0.6, -0.6, 0.8);
            o += vec3(0.9, 0.97, 1.0) * smoothstep(0.17, 0.14, abs(pane.x)) * smoothstep(0.13, 0.10, abs(pane.y)) * smoothstep(0.010, 0.022, abs(pane.x)) * step(0.0, N.z) * 0.9;
            o += bright * smoothstep(0.05, 0.02, abs(length(N.xy) - 0.86)) * smoothstep(0.2, 0.7, dot(N.xy, vec2(0.6, -0.8))) * 0.6 + m * 0.15;
            gl_FragColor = vec4(o, fade);
            #include <colorspace_fragment>
            return;
          }
          vec3 b = mirrored(normalize(refract(-V, N, 0.72) + vec3(vP.xy * 0.5, 0.0)), 1.5);
          float f = 0.05 + 0.95 * pow(1.0 - max(0.0, dot(N, V)), 3.0);
          float vein = texture2D(noise, vP.xy * vec2(0.42, 0.25)).g;
          o = hue * (b * 1.15 + 0.10 + 0.55 * smoothstep(0.35, 0.8, vein) * (0.35 + air)) + m * f * 1.4 + bright * 0.20 * (1.0 - f);
          if (vWing.x > -0.5) {
            // a crystal of the wing: deep in colour at its root, clear at the tip, faces within, its edges drawn with light
            vec3 q = texture2D(facet, vP.xy * vec2(0.9, 0.55) + N.xy * 0.4).rgb;
            vec3 low1 = mix(deep1 * 0.42, vec3(0.01, 0.05, 0.18), 0.22), high1 = mix(mix(deep1, bright, 0.78) * 1.15, vec3(0.80, 0.94, 1.0), 0.12 + 0.35 * vWing.y * vWing.y * vWing.y);
            float l = vWing.y;
            o = mix(low1, high1, clamp(pow(q.b, 2.6) * 0.75 + l * l * l * 0.75 - 0.22 + 0.42 * dot(N, vec3(-0.5, 0.75, 0.2)), 0.0, 1.0));
            o *= mix(0.75, 1.15, l);
            o += m * f * 0.9 + m * m * 0.10;
            float edge = smoothstep(0.10 + 0.05 * fwidth(vWing.x), 0.0, vWing.x);
            o += (high1 * 0.55 + 0.25) * edge * (0.25 + 0.75 * l) + vec3(0.9, 0.97, 1.0) * smoothstep(0.86, 0.90, vWing.x) * 0.35 * l;
            // light stands in it near the tip; a little of what is behind shows through
            o += high1 * exp(-pow((l - 0.72 - 0.10 * sin(time * 0.9 + vP.x * 5.0)) * 5.5, 2.0)) * 0.42 * (0.4 + q.b);
            clear1 = 0.80 + 0.20 * max(edge, 1.0 - l);
          }
        } else {
          vec3 k = mix(vec3(1.0), hue, 0.55);
          vec3 s = clamp(m * 1.12, 0.0, 1.0); s = s * s * (3.0 - 2.0 * s);
          o = s * s * 0.55 * k + s * hue * mix(0.5, 1.12, shine) + hue * air * (1.0 - shine) * 0.55 + hue * 0.05;
          // steel close to the stone takes its colour
          o += bright * 0.10 * smoothstep(0.1, -0.8, N.y) * shine;
        }
        o = mix(o, hue * (0.75 + 0.5 * dot(N, V)), vStuff.y);
        o *= mix(0.55, 1.0, smoothstep(-0.40, -0.10, vP.z));
        o += vec3(1.0, 0.97, 0.9) * exp(-pow((vP.x + vP.y * 0.6 - sweep) * 6.0, 2.0)) * (vWing.x > -0.5 ? 0.16 : 0.42);
        gl_FragColor = vec4(o, fade * clear1);
        #include <colorspace_fragment>
      }`,
  });
}
/** the stone: faces on it, two depths of faces in it, a light that wanders, sparks where a face meets the eye */
function gem(u: Uniforms) {
  return new T.ShaderMaterial({
    uniforms: u, transparent: true,
    vertexShader: 'uniform float behind; varying vec3 vP, vW, vN; void main() { vP = position; vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vN = mat3(modelMatrix) * normal; gl_Position = projectionMatrix * viewMatrix * w; gl_Position.z += behind * gl_Position.w; }',
    fragmentShader: /* glsl */ `
      varying vec3 vP, vW, vN;
      uniform sampler2D room, facet; uniform vec3 deep1, bright, air; uniform float fade, sweep, time, seed;
      ${MIRROR}
      void main() {
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        float back = step(dot(N, V), 0.0); if (back > 0.5) N = -N;
        vec2 u = vP.xy * 0.55 + seed;
        vec3 a = texture2D(facet, u).rgb;
        vec3 F = normalize(N + vec3((a.rg - 0.5) * 1.25, 0.0));
        vec2 look = V.xy / max(0.3, V.z) + vP.xy * 0.30;
        vec3 b = texture2D(facet, u * 1.35 + 0.31 - look * 0.13 - (a.rg - 0.5) * 0.16).rgb;
        vec3 c = texture2D(facet, u.yx * 0.85 + 0.67 - look.yx * 0.24 - (a.gr - 0.5) * 0.24 - (b.gr - 0.5) * 0.1).rgb;
        float wander = 0.5 + 0.5 * sin(time * 0.7 + seed * 9.0);
        vec2 q = vP.xy - vec2(0.24 * cos(time * 0.5 + seed), -0.30 + 0.5 * wander);
        float core = exp(-dot(q, q) * 2.6);
        vec3 o = mix(deep1 * 0.13, mix(deep1, bright, 0.80) * 1.20, pow(b.b, 2.0));
        o += mix(deep1, bright, 0.6) * pow(c.b, 3.0) * (0.55 + 1.1 * core);
        o *= 0.74 + 0.90 * core + 0.34 * smoothstep(0.5, -0.7, vP.y);
        // full colour in the shadows, white only at the peaks
        o = max(vec3(0.0), mix(vec3(dot(o, vec3(0.2, 0.7, 0.1))), o, 1.42));
        o = mix(o, vec3(1.0) * dot(o, vec3(0.33)) * 1.5, 0.30 * smoothstep(0.75, 1.6, dot(o, vec3(0.33)) * 2.0));
        vec3 R = normalize(reflect(-V, F) + vec3(vP.xy * 0.22, 0.0));
        float f = 0.07 + 0.93 * pow(1.0 - max(0.0, dot(F, V)), 4.0);
        o += mirrored(R, 0.5) * f * 1.5 + smoothstep(0.72, 1.0, mirrored(R, 1.0).g) * 0.20;
        // the cut rim
        o += bright * 0.35 * smoothstep(0.3, 0.8, length(N.xy)) * smoothstep(-0.3, 0.7, N.y + 0.2);
        float twinkle = pow(max(0.0, sin(time * 1.1 + b.r * 41.0 + b.g * 67.0 + seed * 5.0)), 40.0) * smoothstep(0.5, 0.9, b.b);
        o += vec3(1.0, 0.98, 0.94) * (twinkle * 0.8 + exp(-pow((vP.x + vP.y * 0.6 - sweep) * 4.6, 2.0)) * 0.38);
        gl_FragColor = vec4(o, fade);
        #include <colorspace_fragment>
      }`,
  });
}

interface Shapes { frame: T.BufferGeometry; stone: T.BufferGeometry; behind: T.BufferGeometry }
interface Pose { y: number; fade: number; size: number; stretch?: number; turn?: number; sweep?: number; spread?: number; spin?: number; bare?: boolean }

class Slot {
  readonly group = new T.Group();
  private readonly number = new T.Group();
  private readonly u: Uniforms;
  private readonly parts: T.Mesh[];
  private readonly shapes: Shapes[];
  constructor(shapes: Shapes[], shared: Uniforms, order: number, seed: number, behind: number) {
    this.shapes = shapes;
    this.u = { ...shared, fade: { value: 1 }, sweep: { value: -9 }, spread: { value: 1 }, spin: { value: 0 }, seed: { value: seed }, behind: { value: behind }, deep1: { value: new T.Color() }, bright: { value: new T.Color() } };
    const m = metal(this.u);
    this.parts = [new T.Mesh(shapes[0].behind, m), new T.Mesh(shapes[0].frame, m), new T.Mesh(shapes[0].stone, gem(this.u))];
    this.parts.forEach((p, i) => (p.renderOrder = order + i));
    this.number.add(this.parts[1], this.parts[2]);
    this.group.add(this.parts[0], this.number);
  }
  show(figure: number, p: Pose) {
    this.group.visible = p.fade > 0.01;
    if (!this.group.visible) return;
    const s = this.shapes[figure - 1];
    this.parts[0].geometry = s.behind;
    this.parts[1].geometry = s.frame;
    this.parts[2].geometry = s.stone;
    this.parts[0].visible = !p.bare;
    this.group.position.y = p.y;
    this.group.scale.set(p.size, p.size * (p.stretch ?? 1), p.size);
    this.number.rotation.y = p.turn ?? 0;
    this.u.fade.value = p.fade;
    this.u.sweep.value = p.sweep ?? -9;
    this.u.spread.value = p.spread ?? 1;
    this.u.spin.value = p.spin ?? 0;
    (this.u.deep1.value as T.Color).copy(HUES[figure - 1][0]);
    (this.u.bright.value as T.Color).copy(HUES[figure - 1][1]);
  }
}

const clamp = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - (1 - clamp(x)) ** 3;
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
/** goes a little past its end and comes back */
const past = (x: number) => { const t = clamp(x) - 1; return 1 + 2.4 * t ** 3 + 1.4 * t ** 2; };

/** places of the figures, left middle right; the screen is 3.25 x 2.39. The middle one stands back, so that the ship is seen over it */
const AT: [number, number, number][] = [[-1.03, -0.235, 0], [0, -0.17, -0.3], [1.03, -0.235, 0]];
const BIG = [0.71, 0.58, 0.71];
/** where the shelf with the held balls is */
const SHELF = -0.985;
/** how long the old figures take to run out and the new ones to come down, ms (measured, docs/research/pachinko-cabinet.md) */
const OUT = 270;
const IN = 330;

export class Figures {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(28.4, 272 / 200, 0.1, 50);
  readonly hud: Hud;
  readonly change: Change;
  private readonly shared: Uniforms;
  private readonly reels: { now: Slot; old: Slot; trail: Slot[] }[];
  private readonly sparks: Sparks;
  private readonly globes: T.Mesh[];
  private readonly calm: boolean;
  /** how many balls were held in the last picture, when each came, and when one last left */
  private seen = 0;
  private born: number[] = [];
  private shiftAt = -1e9;

  constructor(calm: boolean, air: Air, baked: Baked) {
    this.calm = calm;
    this.shared = { time: { value: 0 }, room: { value: baked.room }, noise: { value: baked.noise }, facet: { value: facets() }, air: air.u.sky };
    const shapes = HUES.map((_, i): Shapes => ({ ...digit(i + 1), behind: ornament(i + 1) }));
    this.reels = AT.map(([x, , z], i) => {
      /** `behind`: in depth only, so that copies in the same place do not cut into one another */
      const make = (order: number, behind = 0) => {
        const s = new Slot(shapes, this.shared, order, i * 0.37, behind);
        const g = new T.Group();
        g.position.set(x, 0, z);
        g.add(s.group);
        this.scene.add(g);
        return s;
      };
      return { trail: [make(2, 0.02), make(6, 0.01)], old: make(10), now: make(i === 1 ? 14 : 18) };
    });
    // --- the shelf: a steel rail hung with ice, cups for the held balls, a stand for the one that is being drawn
    const u: Uniforms = { ...this.shared, fade: { value: 1 }, sweep: { value: -9 }, spread: { value: 1 }, spin: { value: 0 }, behind: { value: 0 }, deep1: { value: new T.Color('#0592b4') }, bright: { value: new T.Color('#7fe8ff') } };
    const steel = metal(u);
    const shelf = new T.Mesh(rail(), steel);
    shelf.renderOrder = 40;
    this.scene.add(shelf);
    const ball = globe();
    this.globes = Array.from({ length: 5 }, () => {
      const m = new T.Mesh(ball, steel);
      m.renderOrder = 44;
      this.scene.add(m);
      return m;
    });
    this.sparks = new Sparks(this.shared, AT, BIG);
    this.hud = new Hud(this.shared);
    this.change = new Change(this.shared.facet, baked.room);
    this.scene.add(this.sparks.back, this.sparks.front, this.hud.mesh, this.hud.shade(AT, BIG), this.change.mesh);
    this.camera.position.set(0, 0.1, 4.75);
    this.camera.lookAt(0, 0, 0);
  }

  /** `t`: ms since `spin` started; `from`: the figures that stood before; `glow` gets the light they throw */
  update(now: number, spin: Spin, t: number, from: [number, number, number], held: number, running: boolean, glow: T.Color[]) {
    this.shared.time.value = (now / 1000) % 3600;
    const live = this.calm ? 0 : 1;
    this.camera.position.x = 0.05 * live * Math.sin(now / 2600);
    this.camera.position.y = 0.1 + 0.02 * live * Math.sin(now / 1900);
    this.camera.lookAt(0, 0, 0);
    this.camera.updateMatrixWorld();
    this.reels.forEach((reel, i) => {
      const y = AT[i][1], size = BIG[i], stop = spin.stops[i];
      const idle = 0.010 * live * Math.sin(now / 900 + i * 1.7);
      // out: a breath upwards, then the old figure falls away, faster and faster, drawn out by its speed
      const fall = (ms: number) => { const p = clamp((ms - 45) / (OUT - 45)); return { p, y: y + 0.030 * Math.sin(clamp(ms / 60) * Math.PI) - 1.75 * p ** 2.1 }; };
      const a = fall(t);
      reel.old.show(from[i], { y: a.y, fade: 1 - a.p ** 1.7, size, stretch: 1 + 0.28 * a.p, spread: 1 - 0.55 * smooth(t / 200) });
      const come = (ms: number) => (ms - (stop - IN)) / IN;
      const drop = (k: number) => y + 1.05 * (1 - ease(k)) ** 1.25;
      const rest = t - stop, k = come(t);
      const running1 = t > OUT && k < 0;
      // copies that lag behind: the smear of a figure in motion. Between out and in, if there is time, others run through
      reel.trail.forEach((g, n) => {
        const lag = 26 * (n + 1);
        if (a.p > 0.02 && a.p < 1) g.show(from[i], { y: fall(t - lag).y, fade: (0.34 - 0.13 * n) * (1 - a.p), size, stretch: 1 + 0.35 * a.p, spread: 0.45 });
        else if (k > 0 && k < 1) g.show(spin.figures[i], { y: drop(come(t - lag * 1.3)) + 0.02, fade: (0.42 - 0.16 * n) * clamp(k * 3) * (1 - k), size, stretch: 1.12, spread: 0.2, bare: true });
        else if (running1 && stop > 1100) {
          const step = t / 300 + n / 2 + i * 0.21, place = step % 1;
          const f = 1 + ((from[i] + Math.floor(step) * 2 + n) % FIGURES);
          g.show(f, { y: y + 1.35 - 2.7 * place, fade: 0.5 * Math.sin(place * Math.PI) * clamp((t - OUT) / 200) * clamp((stop - IN - t) / 160), size, stretch: 1.22, bare: true });
        } else g.show(1, { y: 0, fade: 0, size });
      });
      // in: comes down from above out of the clear and stands; then the wings open and the wheel runs out
      const settle = rest > 0 ? Math.exp(-rest / 70) * Math.cos(rest / 28) : 0;
      // half way through its rest the number turns round once, struck by light, after a small swing the other way
      const beat = clamp((rest - 760) / 680), on = beat > 0 && beat < 1;
      const turn = live * (Math.PI * 2 * smooth((beat - 0.12) / 0.80) - 0.16 * Math.sin(clamp(beat / 0.24) * Math.PI) + 0.10 * Math.sin(clamp((beat - 0.86) / 0.14) * Math.PI));
      const kick = on ? Math.sin(beat * Math.PI) : 0;
      const open = rest > -40 ? past((rest + 40) / 420) : 0;
      reel.now.show(spin.figures[i], {
        y: drop(k) + (rest > 0 ? idle * clamp(rest / 400) : 0) - 0.012 * live * settle,
        fade: clamp(k * 1.6) ** 1.3, size: size * (1 + 0.075 * kick * live), stretch: k < 1 ? 1 + 0.16 * (1 - clamp(k)) : 1 - 0.035 * live * settle,
        turn, sweep: on ? -1.5 + 3.0 * beat : rest > 0 && rest < 420 ? -1.4 + (2.8 * rest) / 420 : -9,
        spread: Math.max(0.12, open * (1 - 0.35 * kick)) + 0.03 * live * Math.sin(now / 700 + i),
        spin: live * (0.10 * Math.sin(now / 1700 + i) + 2.4 * Math.exp(-Math.max(0, rest) / 260) + 6.28318 * smooth(beat) * (i === 1 ? -1 : 1) * 0.5),
      });
      this.sparks.set(i, { rest: rest / 1000, beat: on ? beat : -1, rush: Math.max(a.p > 0 && a.p < 1 ? Math.sin(a.p * Math.PI) : 0, running1 && stop > 1100 ? clamp((t - OUT) / 150) * 0.8 : 0, k > 0 && k < 1 ? Math.sin(k * Math.PI) * 0.9 : 0), hue: HUES[(k > 0 ? spin.figures[i] : from[i]) - 1][1] });
      const lit = rest > -80 ? clamp((rest + 80) / 160) : 0;
      glow[i].copy(HUES[spin.figures[i] - 1][1]).multiplyScalar(0.5 * lit + 0.35 * kick + 0.45 * lit * Math.exp(-Math.max(0, rest) / 160));
      glow[i].add(new T.Color().copy(HUES[from[i] - 1][1]).multiplyScalar(0.5 * (1 - a.p)));
    });
    this.change.update(now);
    this.sparks.tick(live);
    this.hud.update(now, spin, t, from, running, this.calm);
    // --- held balls, first in at the right end; one of them goes over to the stand when its draw starts
    if (held > this.seen) for (let i = this.seen; i < held; i++) this.born[i] = now;
    if (held < this.seen) this.shiftAt = now;
    this.seen = held;
    const slide = 1 - ease((now - this.shiftAt) / 260);
    for (let i = 0; i < 4; i++) {
      const age = clamp((now - (this.born[i] ?? 0)) / 300);
      const s = i < held ? 0.35 + 0.65 * past(age) : 0;
      this.place(i, cup(i) - 0.235 * slide, SHELF + 0.105 + 0.22 * (1 - ease(age)) + 0.004 * live * Math.sin(now / 700 + i), s, now / 1600 + i * 1.3);
    }
    this.place(4, STAND - 0.36 * slide, SHELF + 0.135 + 0.16 * Math.sin(slide * Math.PI), running ? 1.22 : 0, now / 500);
  }
  private place(i: number, x: number, y: number, s: number, turn: number) {
    const m = this.globes[i];
    m.visible = s > 0;
    m.position.set(x, y, 0.16);
    m.scale.setScalar(s);
    m.rotation.y = this.calm ? 0 : turn;
  }
}
const cup = (i: number) => -0.36 - i * 0.235;
const STAND = 0.02;

function rail() {
  const p = new Parts();
  const chrome = { shine: 0.9 }, brass = { shine: 0.75 };
  const x0 = cup(3) - 0.17, x1 = cup(0) + 0.16, w = x1 - x0, x = (x0 + x1) / 2;
  p.box(w, 0.036, 0.16, '#ffffff', chrome, [x, SHELF, 0.12], 0.012);
  p.box(w - 0.06, 0.05, 0.10, '#14305e', { shine: 0.6 }, [x, SHELF - 0.045, 0.11], 0.012);
  p.box(w - 0.16, 0.010, 0.02, '#ff8a2a', { glow: 0.9 }, [x, SHELF - 0.045, 0.17], 0.003);
  for (const s of [x0, x1]) p.add(new T.SphereGeometry(0.030, 12, 8), '#ffc060', brass, at(s, SHELF, 0.12, 0, 0, 0, [1, 1, 2.4]));
  for (const s of [x0 + 0.05, x1 - 0.05]) p.add(new T.CylinderGeometry(0.009, 0.009, 0.4, 8), '#ffffff', chrome, [s, SHELF - 0.2, 0.05]);
  const seat = (sx: number, sy: number, k: number) => {
    p.add(new T.LatheGeometry([[0.030, -0.045], [0.062, -0.030], [0.074, 0.0], [0.080, 0.022], [0.070, 0.026], [0.060, 0.006], [0.0, -0.012]].map(([r, y]) => new T.Vector2(r * k, y * k)), 22), '#ffc060', brass, [sx, sy + 0.030, 0.16]);
  };
  for (let i = 0; i < 4; i++) seat(cup(i), SHELF + 0.015, 1);
  // the stand: a stepped foot with a lamp, two wings of ice
  p.add(new T.LatheGeometry([[0, 0.012], [0.05, 0.010], [0.062, -0.012], [0.095, -0.028], [0.15, -0.040], [0.17, -0.060], [0.15, -0.085], [0, -0.09]].map(([r, y]) => new T.Vector2(r, y)), 8), '#ffffff', chrome, at(STAND, SHELF + 0.02, 0.13, 0, Math.PI / 8));
  p.add(new T.TorusGeometry(0.112, 0.008, 6, 32), '#ff8a2a', { glow: 0.9 }, at(STAND, SHELF - 0.008, 0.13, Math.PI / 2));
  seat(STAND, SHELF + 0.035, 1.15);
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) {
    const g = new T.ConeGeometry(0.026, 0.17 - i * 0.03, 4);
    g.translate(0, 0.08 - i * 0.014, 0);
    p.add(g, '#bfe4ff', { shine: 0.9, plate: 1, snow: 0.6 }, at(STAND + s * (0.10 + i * 0.026), SHELF - 0.02, 0.13, 0, 0, s * -(0.42 + i * 0.36)), true);
  }
  // icicles under the rail
  const rnd = dice(12);
  for (let i = 0; i < 15; i++) {
    const l = 0.03 + rnd() * 0.07;
    p.add(new T.ConeGeometry(0.010, l, 5), '#bfe4ff', { shine: 0.9, plate: 1, snow: 0.4 }, at(x0 + 0.05 + rnd() * (w - 0.1), SHELF - 0.065 - l / 2, 0.14, Math.PI));
  }
  return p.build();
}
/** a held ball: a globe of clear ice in a brass cage, with a cut star of light in it */
function globe() {
  const p = new Parts();
  p.add(new T.SphereGeometry(0.074, 32, 20), '#8fe6ff', { shine: 1, plate: 0.8, snow: 0.85 });
  p.add(new T.TorusGeometry(0.078, 0.0055, 8, 40), '#ffc060', { shine: 0.85 }, at(0, 0, 0, 0, 0, 0, [1, 1, 1]));
  for (const s of [-1, 1]) p.add(new T.SphereGeometry(0.0105, 8, 6), '#ffc060', { shine: 0.85 }, [s * 0.079, 0, 0.005]);
  p.add(new T.LatheGeometry([[0, 0.106], [0.010, 0.100], [0.010, 0.092], [0.024, 0.088], [0.030, 0.076], [0.042, 0.066]].map(([r, y]) => new T.Vector2(r, y)), 18), '#ffc060', { shine: 0.8 });
  return p.build();
}
