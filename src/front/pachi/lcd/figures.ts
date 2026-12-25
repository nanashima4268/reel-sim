import * as T from 'three';
import { FIGURES, type Spin } from '../../../engine/pachi/show.ts';
import { dice } from './dice.ts';
import type { Baked } from './bake.ts';
import { cardMaterial, cards } from './cards.ts';
import { Captain } from './crew.ts';
import { Change } from './change.ts';
import { Hud } from './hud.ts';
import { before, behind, digit, HUES } from './ornament.ts';
import { PARTS } from './sheet.ts';
import { Sparks } from './sparks.ts';
import type { Air } from './stages.ts';

/** cut faces of a stone: flat triangles of all directions (red, green), each with a light running across it (blue) */
function facets() {
  const N = 1024, K = 9, S = N / K;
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
    const [lo, hi] = [r[2] ** 1.5 * 165, r[2] ** 0.8 * 190 + r[3] * 65];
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
  g.strokeStyle = 'rgba(0,0,255,.55)';
  g.lineWidth = 2;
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

/** the steel frames of the figures: broad chamfers brushed along the outline, lips polished like a mirror */
function metal(u: Uniforms) {
  return new T.ShaderMaterial({
    uniforms: u, transparent: true,
    vertexShader: /* glsl */ `
      attribute vec3 tint; attribute vec4 stuff; uniform float behind;
      varying vec3 vP, vW, vN, vO, vTint; varying vec4 vStuff;
      void main() {
        vP = position; vO = normal; vTint = tint; vStuff = stuff;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vW = w.xyz; vN = mat3(modelMatrix) * normal;
        gl_Position = projectionMatrix * viewMatrix * w;
        gl_Position.z += behind * gl_Position.w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP, vW, vN, vO, vTint; varying vec4 vStuff;
      uniform sampler2D room, noise, facet; uniform vec3 bright, air; uniform float fade, sweep, time;
      ${MIRROR}
      void main() {
        vec3 N = normalize(vN), V = normalize(cameraPosition - vW);
        if (dot(N, V) < 0.0) N = -N;
        // along the edge the face belongs to, and across it
        vec2 e = normalize(vec2(-vO.y, vO.x) + 1e-4);
        float run = dot(vP.xy, e), off = dot(vP.xy, vec2(-e.y, e.x));
        float grain = texture2D(noise, vec2(run * 0.10, off * 3.1)).b * 0.6 + texture2D(noise, vec2(run * 0.035 + 0.3, off * 1.3)).b * 0.4 - 0.5;
        float cloud = texture2D(noise, vP.xy * 0.55 + 0.17).r;
        vec3 R = reflect(-V, normalize(N + vec3(vec2(-e.y, e.x) * grain * 0.20 * vStuff.z, 0.0)));
        // near things: the mirrored room shifts along the part
        R = normalize(R + vec3(vP.x * 0.42 + run * 0.18, vP.y * 0.34, 0.0));
        vec3 m = mirrored(R, mix(4.2 - 4.0 * vStuff.x, 2.2, vStuff.z));
        m = m * m * (3.0 - 2.0 * min(m, vec3(1.0))) * 1.35 + m * 0.18;
        // brushed plate also scatters: light from above and from the left, darker at its foot
        float lit = max(0.0, dot(N, normalize(vec3(-0.45, 0.80, 0.55))));
        vec3 plate = vec3(0.60, 0.66, 0.76) * (0.10 + 0.80 * lit * lit) * (0.80 + 0.55 * grain + 0.35 * (cloud - 0.5)) + m * 0.42;
        vec3 o = mix(m, plate, vStuff.z) * mix(vec3(1.0), vTint, 0.75);
        // steel close to the stone takes its colour; the lamp on the ship warms edges that look up to the middle
        o += bright * (0.05 + 0.16 * smoothstep(0.2, -0.8, N.y)) * vStuff.x * (0.4 + 0.6 * vStuff.z);
        o += vec3(1.0, 0.46, 0.12) * pow(max(0.0, dot(N, normalize(vec3(-vW.x * 0.9, 1.0, -0.2)))), 3.0) * 0.22 * vStuff.x;
        o += air * 0.04;
        o *= mix(0.45, 1.0, smoothstep(-0.09, 0.02, abs(vP.z) - 0.02));
        o += vec3(1.0, 0.97, 0.9) * exp(-pow((vP.x + vP.y * 0.6 - sweep) * 6.0, 2.0)) * 0.5;
        gl_FragColor = vec4(o, fade);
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
        if (dot(N, V) < 0.0) N = -N;
        vec2 u = vP.xy * 0.62 + seed;
        vec3 a = texture2D(facet, u).rgb;
        vec3 F = normalize(N + vec3((a.rg - 0.5) * 1.1, 0.0));
        vec2 look = V.xy / max(0.3, V.z) + vP.xy * 0.30;
        // two more layers of faces deeper in, bent by the first
        vec3 b = texture2D(facet, u * 1.25 + 0.31 - look * 0.17 - (a.rg - 0.5) * 0.16).rgb;
        vec3 c = texture2D(facet, u.yx * 0.70 + 0.67 - look.yx * 0.30 - (a.gr - 0.5) * 0.24 - (b.gr - 0.5) * 0.1).rgb;
        // a light stands in it and wanders slowly
        float wander = 0.5 + 0.5 * sin(time * 0.7 + seed * 9.0);
        vec2 q = vP.xy - vec2(0.24 * cos(time * 0.5 + seed), -0.34 + 0.45 * wander);
        float core = exp(-dot(q, q) * 1.9), foot = smoothstep(0.55, -0.75, vP.y);
        // each face has a light of its own by the way it looks
        float dir = dot(a.rg - 0.5, vec2(-0.5, 0.85)) + dot(b.rg - 0.5, vec2(0.45, 0.6)) * 0.7;
        float face = clamp(-0.03 + 0.52 * a.b + 0.36 * b.b + dir * 1.25 + 0.22 * core + 0.08 * foot, 0.0, 1.2);
        vec3 o = mix(deep1 * 0.10, deep1 * 1.15, smoothstep(0.05, 0.50, face));
        o = mix(o, bright, smoothstep(0.42, 0.88, face));
        o = mix(o, mix(bright, vec3(1.0), 0.75), smoothstep(0.86, 1.12, face) * 0.85);
        o += mix(deep1, bright, 0.35) * pow(c.b, 3.0) * (0.20 + 0.6 * core);
        o *= 0.80 + 0.45 * core + 0.18 * foot;
        // the edges between the faces: thin light
        float line = smoothstep(0.52, 0.95, a.b - texture2D(facet, u, 2.5).b + 0.5);
        o += bright * line * line * (0.10 + 0.35 * core);
        vec3 R = normalize(reflect(-V, F) + vec3(vP.xy * 0.25, 0.0));
        float f = 0.05 + 0.95 * pow(1.0 - max(0.0, dot(F, V)), 4.0);
        vec3 sky1 = mirrored(R, 0.0);
        o += sky1 * f * 1.2 + smoothstep(0.80, 1.05, sky1.g) * vec3(0.16);
        // the cut rim, and the shadow of the frame on it
        o += bright * 0.40 * smoothstep(0.3, 0.8, length(N.xy)) * smoothstep(-0.3, 0.7, N.y + 0.2);
        float twinkle = pow(max(0.0, sin(time * 1.1 + b.r * 41.0 + b.g * 67.0 + seed * 5.0)), 40.0) * smoothstep(0.5, 0.9, b.b);
        o += vec3(1.0, 0.98, 0.94) * (twinkle * 0.8 + exp(-pow((vP.x + vP.y * 0.6 - sweep) * 4.6, 2.0)) * 0.38);
        gl_FragColor = vec4(o, fade);
        #include <colorspace_fragment>
      }`,
  });
}

interface Shapes { frame: T.BufferGeometry; stone: T.BufferGeometry; behind: T.BufferGeometry; before: T.BufferGeometry[] }
interface Pose { y: number; fade: number; size: number; stretch?: number; turn?: number; sweep?: number; spread?: number; spin?: number; bare?: boolean }

class Slot {
  readonly group = new T.Group();
  private readonly number = new T.Group();
  private readonly u: Uniforms;
  private readonly parts: T.Mesh[];
  private readonly shapes: Shapes[];
  /** at which foot the instrument hangs: 0 left, 1 right */
  private readonly side: number;
  constructor(shapes: Shapes[], shared: Uniforms, order: number, seed: number, behind: number, side: number) {
    this.shapes = shapes;
    this.side = side;
    this.u = { ...shared, fade: { value: 1 }, sweep: { value: -9 }, spread: { value: 1 }, spin: { value: 0 }, seed: { value: seed }, behind: { value: behind }, deep1: { value: new T.Color() }, bright: { value: new T.Color() } };
    const m = cardMaterial(this.u);
    this.parts = [new T.Mesh(shapes[0].behind, m), new T.Mesh(shapes[0].frame, metal(this.u)), new T.Mesh(shapes[0].stone, gem(this.u)), new T.Mesh(shapes[0].before[side], m)];
    this.parts.forEach((p, i) => (p.renderOrder = order + i));
    this.number.add(this.parts[1], this.parts[2]);
    this.group.add(this.parts[0], this.number, this.parts[3]);
  }
  show(figure: number, p: Pose) {
    this.group.visible = p.fade > 0.01;
    if (!this.group.visible) return;
    const s = this.shapes[figure - 1];
    this.parts[0].geometry = s.behind;
    this.parts[1].geometry = s.frame;
    this.parts[2].geometry = s.stone;
    this.parts[3].geometry = s.before[this.side];
    this.parts[0].visible = this.parts[3].visible = !p.bare;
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
const AT: [number, number, number][] = [[-1.03, -0.36, 0], [0, -0.30, -0.3], [1.03, -0.36, 0]];
const BIG = [0.71, 0.58, 0.71];
/** where the shelf with the held balls is */
const SHELF = -1.035;
/** how long the old figures take to run out and the new ones to come down, ms (measured, docs/research/pachinko-cabinet.md) */
const OUT = 270;
const IN = 330;

export class Figures {
  readonly scene = new T.Scene();
  readonly camera = new T.PerspectiveCamera(28.4, 272 / 200, 0.1, 50);
  readonly hud: Hud;
  readonly change: Change;
  readonly captain: Captain;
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
    this.shared = { live: { value: calm ? 0 : 1 }, map: { value: new T.Texture() }, time: { value: 0 }, room: { value: baked.room }, noise: { value: baked.noise }, facet: { value: facets() }, air: air.u.sky };
    const shapes = HUES.map((_, i): Shapes => ({ ...digit(i + 1), behind: behind(i + 1), before: [-1, 1].map((s) => before(i + 1, s)) }));
    this.reels = AT.map(([x, , z], i) => {
      /** `behind`: in depth only, so that copies in the same place do not cut into one another */
      const make = (order: number, behind = 0) => {
        const s = new Slot(shapes, this.shared, order, i * 0.37, behind, i ? 1 : 0);
        const g = new T.Group();
        g.position.set(x, 0, z);
        g.add(s.group);
        this.scene.add(g);
        return s;
      };
      return { trail: [make(2, 0.02), make(6, 0.01)], old: make(10), now: make(i === 1 ? 14 : 18) };
    });
    // --- the shelf: a slab of ice for the held balls, and a smaller one for the ball that is being drawn
    const u: Uniforms = { ...this.shared, fade: { value: 1 }, sweep: { value: -9 }, spread: { value: 1 }, spin: { value: 0 }, deep1: { value: new T.Color('#0467a8') }, bright: { value: new T.Color('#6fdcff') } };
    const cut = cardMaterial(u);
    const slab = cardMaterial({ ...u, deep1: { value: new T.Color('#07407e') }, bright: { value: new T.Color('#48a4e6') } });
    const shelf = new T.Mesh(cards([
      { cell: PARTS.shelf, at: [(cup(0) + cup(3)) / 2, SHELF - 0.008, 0], high: 0.205, tint: 0.92, dim: 0.25 },
      { cell: PARTS.stand, at: [STAND, SHELF - 0.012, 0], high: 0.205, tint: 0.92, dim: 0.25 },
      { cell: PARTS.cradle, at: [STAND, SHELF + 0.052, 0], high: 0.105 },
    ]), slab);
    shelf.renderOrder = 40;
    this.scene.add(shelf);
    const ball = cards([{ cell: PARTS.ball, at: [0, 0, 0], high: 0.185, tint: 0.92 }]);
    this.globes = Array.from({ length: 5 }, () => {
      const m = new T.Mesh(ball, cut);
      m.renderOrder = 44;
      this.scene.add(m);
      return m;
    });
    this.sparks = new Sparks(this.shared, AT, BIG);
    this.hud = new Hud(this.shared);
    this.change = new Change(this.shared.facet, baked.room);
    this.captain = new Captain(this.shared, { key: air.u.key, rim: air.u.rim });
    this.scene.add(this.captain.mesh, this.sparks.back, this.sparks.front, this.hud.mesh, this.hud.shade(AT, BIG), this.change.mesh);
    this.camera.position.set(0, 0.1, 4.75);
    this.camera.lookAt(0, 0, 0);
  }

  /** the path-traced pieces round the figures */
  async load(base: string) {
    const map = await new T.TextureLoader().loadAsync(`${base}aurora-parts.webp`);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    this.shared.map.value = map;
    // nobody waits for these: she comes first when the ship has gone on
    void this.captain.load(base);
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
      const idle = 0.014 * live * Math.sin(now / 620 + i * 1.7);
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
        // between its turns it swings a little, so that the light runs along the steel
        turn: turn + 0.13 * live * Math.sin(now / 760 + i * 1.3) * clamp((rest - 200) / 500) * (on ? 0 : 1) * clamp(rest > 1440 ? (rest - 1440) / 400 : (760 - rest) / 300), sweep: on ? -1.5 + 3.0 * beat : rest > 0 && rest < 420 ? -1.4 + (2.8 * rest) / 420 : -9,
        spread: Math.max(0.12, open * (1 - 0.35 * kick)) + 0.03 * live * Math.sin(now / 700 + i),
        spin: live * (0.16 * Math.sin(now / 1100 + i) + 2.4 * Math.exp(-Math.max(0, rest) / 260) + 6.28318 * smooth(beat) * (i === 1 ? -1 : 1) * 0.5),
      });
      this.sparks.set(i, { rest: rest / 1000, beat: on ? beat : -1, rush: Math.max(a.p > 0 && a.p < 1 ? Math.sin(a.p * Math.PI) : 0, running1 && stop > 1100 ? clamp((t - OUT) / 150) * 0.8 : 0, k > 0 && k < 1 ? Math.sin(k * Math.PI) * 0.9 : 0), hue: HUES[(k > 0 ? spin.figures[i] : from[i]) - 1][1] });
      const lit = rest > -80 ? clamp((rest + 80) / 160) : 0;
      glow[i].copy(HUES[spin.figures[i] - 1][1]).multiplyScalar(0.5 * lit + 0.35 * kick + 0.45 * lit * Math.exp(-Math.max(0, rest) / 160));
      glow[i].add(new T.Color().copy(HUES[from[i] - 1][1]).multiplyScalar(0.5 * (1 - a.p)));
    });
    this.change.update(now);
    this.captain.update(now, this.calm);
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
      this.place(i, cup(i) - 0.235 * slide, SHELF + 0.120 + 0.22 * (1 - ease(age)) + 0.004 * live * Math.sin(now / 700 + i), s, now / 1600 + i * 1.3);
    }
    this.place(4, STAND - 0.36 * slide, SHELF + 0.165 + 0.16 * Math.sin(slide * Math.PI), running ? 1.22 : 0, now / 500);
  }
  private place(i: number, x: number, y: number, s: number, turn: number) {
    const m = this.globes[i];
    m.visible = s > 0;
    m.position.set(x, y, 0);
    m.scale.setScalar(s);
    m.rotation.z = this.calm ? 0 : 0.16 * Math.sin(turn);
  }
}
const cup = (i: number) => -0.36 - i * 0.235;
const STAND = 0.02;
