import * as T from 'three';
import { BEATS, CALL, type Change, LONG, type Look, type Omen, RED } from '../../../engine/pachi/omen.ts';
import { dice } from './dice.ts';
import { LAMP_HUES } from './lamps.ts';
import { TELE, WORDS } from './sheet.ts';

/**
 * The warnings before a held ball (decision 0045), laid over the figures. The engine telegraph goes from order to order, one a
 * draw; with full ahead the ship breaks through the ice and sails on under a burning sky (stages.ts) until the draw is over. And
 * the captain, who has the searchlight turned on a lantern that takes on a strong colour. Everything here follows from an `Omen`
 * and the time since the draw's start; it is told no result, and does not know whether there is one yet.
 * Places: x from -1.36 to 1.36, y from -1 to 1, the middle of the screen at 0, 0. The crystal of the board hides the middle above 0.44.
 */
const WIDE = 1040 / 764;
type Box = [x: number, y: number, w: number, h: number];
type Cell = readonly [x: number, y: number, w: number, h: number];
const ALL: Cell = [0, 0, 1, 1];

const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const out = (x: number) => 1 - (1 - clamp(x)) ** 3;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
/** lands large and shrinks to its size within five frames, then goes on shrinking a little (measured, docs/research/pachinko-visual.md) */
const slam = (t: number) => (t < 0 ? 0 : t < 170 ? 1 + 0.9 * (1 - t / 170) ** 2 : 1 - 0.05 * clamp((t - 170) / 1000, 0, 2));
/** a stroke that dies away */
const ring = (t: number, every: number, dies: number) => (t < 0 ? 0 : Math.exp(-t / dies) * Math.cos((t / every) * 6.283));

const VERTEX = /* glsl */ `
  uniform vec4 box; uniform vec3 pose; uniform vec2 pivot; varying vec2 vUv, vAt;
  void main() {
    vUv = uv; vec2 q = (position.xy * box.zw - pivot) * pose.y; q.x += q.y * pose.z;
    float s = sin(pose.x), c = cos(pose.x);
    vAt = vec2(c * q.x - s * q.y, s * q.x + c * q.y) + pivot + box.xy;
    gl_Position = vec4(vAt.x / ${WIDE.toFixed(5)}, vAt.y, 0.0, 1.0);
  }`;
const HEAD = /* glsl */ `
  varying vec2 vUv, vAt; uniform float fade, time, t; uniform vec4 band; uniform vec3 tint, hot;
  /** inside the slanted window of a cut-in: its middle, its half height, its slope */
  float inside() { return smoothstep(-0.002, 0.002, band.y - abs(vAt.y - band.x - band.z * vAt.x)); }`;
const PICTURE = /* glsl */ `
  uniform sampler2D map; uniform vec4 cell; uniform vec2 smear; uniform float sweep, white;
  vec4 at(vec2 u) { vec2 q = clamp(u, vec2(0.002), vec2(0.998)); vec4 c = texture2D(map, vec2(cell.x + q.x * cell.z, 1.0 - cell.y - (1.0 - q.y) * cell.w)); return vec4(c.rgb * c.a, c.a); }
  void main() {
    vec4 c = at(vUv);
    if (abs(smear.x) + abs(smear.y) > 0.002) { for (int i = 1; i < 6; i++) c += at(vUv + smear * float(i) * 0.2); c /= 6.0; }
    vec3 o = c.rgb / max(c.a, 0.001);
    float l = dot(o, vec3(0.3, 0.5, 0.2));
    o = o * tint + hot * (0.15 + l) + vec3(1.0, 0.97, 0.9) * exp(-pow((vAt.x + vAt.y * 0.5 - sweep) * 5.0, 2.0)) * (0.1 + 0.8 * l);
    o = mix(o, vec3(1.0), white);
    gl_FragColor = vec4(o, c.a * fade * inside());
    #include <colorspace_fragment>
  }`;
/** steam that rolls up from below or out of a pipe: it takes the light of the fires */
const STEAM = /* glsl */ `
  uniform sampler2D noise;
  void main() {
    vec2 q = vUv - vec2(0.5, 0.0); float n = texture2D(noise, vec2(q.x * 0.55 + t * 0.03, vUv.y * 0.5 - t * 0.32)).r, m = texture2D(noise, vec2(q.x * 1.3 - t * 0.05, vUv.y * 0.9 - t * 0.55) + n * 0.12).g;
    float a = smoothstep(0.34, 0.80, n * 0.6 + m * 0.5) * smoothstep(1.0, 0.25, vUv.y + abs(q.x) * 0.7) * smoothstep(0.0, 0.10, vUv.y + 0.06);
    gl_FragColor = vec4(mix(tint, hot, smoothstep(0.55, 0.0, vUv.y) * (0.5 + 0.5 * m)), a * fade * inside());
    #include <colorspace_fragment>
  }`;
/** the order that is given glows; and plain washes of colour */
const LIGHT = /* glsl */ `
  uniform float kind, angle;
  void main() {
    vec2 q = vUv * 2.0 - 1.0; float r = length(q), a = 0.0;
    if (kind < 0.5) { float d = abs(atan(q.y, q.x) - angle); a = smoothstep(0.37, 0.27, d) * smoothstep(0.36, 0.42, r) * smoothstep(0.82, 0.76, r) * (0.55 + 0.45 * sin(time * 24.0) * 0.4) + 0.35 * exp(-d * d * 14.0) * exp(-pow((r - 0.6) * 3.2, 2.0)); }
    else if (kind < 1.5) a = 1.0;
    else if (kind < 2.5) { a = pow(max(0.0, 1.0 - r), 2.2); }
    else { float e = abs(q.y); a = smoothstep(1.0, 0.25, e); gl_FragColor = vec4(mix(hot, tint, smoothstep(0.55, 0.2, e)), a * fade); 
      #include <colorspace_fragment>
      return; }
    gl_FragColor = vec4(tint, a * fade * (kind < 1.5 && kind > 0.5 ? 1.0 : inside()));
    #include <colorspace_fragment>
  }`;
/** the sheet of ice before the glass: cracks run out from where she strikes, light comes through them */
const ICE = /* glsl */ `
  uniform sampler2D facet, noise; uniform float hits;
  vec2 cell(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  void main() {
    vec2 p = vAt - vec2(0.05, 0.02); float r = length(p), a = atan(p.y, p.x);
    float reach = hits < 0.5 ? 0.0 : mix(hits < 1.5 ? 0.0 : hits < 2.5 ? 0.70 : 1.25, hits < 1.5 ? 0.70 : hits < 2.5 ? 1.25 : 2.6, clamp(t * 11.0, 0.0, 1.0));
    // rays: broken lines out of the middle, more of them with every stroke
    float n = texture2D(noise, vec2(r * 0.9, a * 0.8)).r - 0.5, many = 5.0 + 3.0 * hits, line = 9.0;
    for (int i = 0; i < 2; i++) {
      float k = many * (1.0 + float(i)), b = (a + n * 0.35 + float(i) * 1.7) / 6.28318 * k, j = floor(b), off = cell(vec2(j, float(i) + 3.0)).x * 0.7 - 0.35;
      float d = abs(fract(b) - 0.5 - off) * r * 6.28318 / k, far = reach * (0.45 + 0.75 * cell(vec2(j, float(i) + 9.0)).y);
      line = min(line, d + smoothstep(far * 0.85, far, r) * 0.6 + float(i) * 0.004);
    }
    // and plates between them
    vec2 g = p * 4.2 + n * 0.5, id = floor(g), f = fract(g); float d1 = 9.0, d2 = 9.0; vec2 who = vec2(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); vec2 c = o + cell(id + o) - f; float d = dot(c, c); if (d < d1) { d2 = d1; d1 = d; who = id + o; } else d2 = min(d2, d); }
    float edge = sqrt(d2) - sqrt(d1), near = smoothstep(reach * 0.75, reach * 0.35, r);
    line = min(line, (edge * 0.24 + 0.004) / max(near, 0.001));
    float w = 0.004 + 0.010 * hits * exp(-r * 1.2), crack = smoothstep(w + 0.004, w * 0.4, line), halo = exp(-line * (26.0 - 5.0 * hits));
    vec3 q = texture2D(facet, vAt * 0.36 + (cell(who) - 0.5) * 0.10 * near).rgb;
    // thick ice: clouds of frost in it, veils of old cracks deep down, a light behind that comes through where it is thin
    float cloud = texture2D(noise, vAt * 0.42 + 0.2).r, rime = texture2D(noise, vAt * 1.7 + cloud * 0.2).g, deep = texture2D(facet, vAt.yx * 0.21 + 0.4 + cloud * 0.03).b;
    vec3 o = mix(vec3(0.004, 0.032, 0.11), vec3(0.07, 0.33, 0.60), smoothstep(0.35, 1.0, cloud * 0.75 + 0.35 * deep)) * (0.72 + 0.5 * cell(who).x * near + 0.30 * q.r);
    o += vec3(0.32, 0.66, 0.90) * (smoothstep(0.45, 1.0, rime) * 0.10 + pow(deep, 5.0) * 0.30 + pow(q.b, 10.0) * 0.22);
    float fire = clamp(hits / 3.0, 0.0, 1.0);
    o += vec3(1.0, 0.30, 0.03) * (exp(-r * r * (3.4 - 0.7 * hits)) * 0.55 * fire + halo * (0.35 + 0.6 * fire));
    o = mix(o, mix(vec3(0.75, 0.93, 1.0), vec3(1.0, 0.78, 0.36), fire), crack);
    o *= 1.0 - 0.35 * smoothstep(0.8, 1.7, r);
    gl_FragColor = vec4(o, fade);
    #include <colorspace_fragment>
  }`;
/** fire and splinters of light that fly out from behind her */
const RUSH = /* glsl */ `
  uniform sampler2D noise;
  void main() {
    vec2 p = vAt - vec2(0.0, 0.10); float r = length(p), a = atan(p.y, p.x) / 6.28318;
    float n = texture2D(noise, vec2(a * 6.0, 0.05 * r - t * 0.55)).b, m = texture2D(noise, vec2(a * 14.0 + 0.4, 0.10 * r - t * 1.1)).r, big = texture2D(noise, vec2(a * 3.0, 0.3)).r;
    float ray = smoothstep(0.52, 0.95, n * 0.55 + m * 0.35 + big * 0.35);
    vec3 o = mix(vec3(0.010, 0.022, 0.085), vec3(0.34, 0.035, 0.004), smoothstep(1.35, 0.25, r)) + vec3(1.0, 0.24, 0.02) * ray * (0.16 + 0.75 * exp(-r * 1.5)) + vec3(1.0, 0.58, 0.18) * exp(-r * r * 4.5) * 0.65;
    o += vec3(0.10, 0.34, 0.85) * smoothstep(0.66, 0.95, m) * smoothstep(0.5, 1.5, r) * 0.55;
    gl_FragColor = vec4(o, fade);
    #include <colorspace_fragment>
  }`;
/** the beam from the lamp to a lantern: snow burns in it */
const BEAM = /* glsl */ `
  uniform sampler2D noise; uniform vec4 way; uniform float grow;
  void main() {
    vec2 d = way.zw - way.xy; float L = length(d); d /= L; vec2 q = vAt - way.xy; float x = dot(q, d), y = dot(q, vec2(-d.y, d.x)), u = x / L;
    float half1 = mix(0.20, 0.075, clamp(u, 0.0, 1.0)), s = abs(y) / half1;
    float n = texture2D(noise, vec2(x * 0.35 - time * 0.25, y * 0.8 + time * 0.05)).r, flake = smoothstep(0.80, 0.95, texture2D(noise, vec2(x * 1.7 - time * 0.45, y * 2.4 + time * 0.3)).b);
    float a = smoothstep(1.0, 0.1, s) * step(0.0, u) * smoothstep(grow, grow - 0.06, u) * (0.55 + 0.6 * n) + flake * smoothstep(1.2, 0.2, s) * step(0.0, u) * step(u, grow) * 0.7;
    float core = exp(-s * s * 7.0) * step(0.0, u) * smoothstep(grow, grow - 0.06, u);
    vec2 e = vAt - way.zw; float hit = exp(-dot(e, e) * 26.0) * step(0.98, grow);
    gl_FragColor = vec4((mix(vec3(1.0, 0.36, 0.04), vec3(1.0, 0.82, 0.50), core) * (a * 0.85 + core * 0.5) + vec3(1.0, 0.75, 0.40) * hit * 0.8) * fade, 1.0);
    #include <colorspace_fragment>
  }`;

type Uniforms = Record<string, T.IUniform>;
interface Shown { box?: Box; turn?: number; size?: number; slant?: number; pivot?: [number, number]; fade?: number; band?: [number, number, number]; tint?: T.ColorRepresentation; hot?: T.ColorRepresentation; much?: number; heat?: number; t?: number; smear?: [number, number]; sweep?: number; white?: number }

class Layer {
  readonly mesh: T.Mesh<T.PlaneGeometry, T.ShaderMaterial>;
  readonly u: Uniforms;
  constructor(scene: T.Object3D, order: number, code: string, own: Uniforms = {}, add = false) {
    this.u = { box: { value: new T.Vector4(0, 0, WIDE, 1) }, pose: { value: new T.Vector3(0, 1, 0) }, pivot: { value: new T.Vector2() }, fade: { value: 1 }, t: { value: 0 }, band: { value: new T.Vector4(0, 9, 0, 0) }, tint: { value: new T.Color(1, 1, 1) }, hot: { value: new T.Color(0, 0, 0) }, ...own };
    this.mesh = new T.Mesh(new T.PlaneGeometry(2, 2), new T.ShaderMaterial({ uniforms: this.u, vertexShader: VERTEX, fragmentShader: `${HEAD}\n${code}`, transparent: true, depthTest: false, depthWrite: false, ...(add && { blending: T.AdditiveBlending }) }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show({ box, turn = 0, size = 1, slant = 0, pivot = [0, 0], fade = 1, band, tint, hot, much = 1, heat = 1, t = 0, smear = [0, 0], sweep = -9, white = 0 }: Shown) {
    this.mesh.visible = fade > 0.003;
    if (!this.mesh.visible) return;
    const { u } = this;
    if (box) u.box.value.set(...box);
    u.pose.value.set(turn, size, slant);
    u.pivot.value.set(...pivot);
    u.fade.value = fade;
    u.t.value = t;
    u.band.value.set(...(band ?? [0, 9, 0]), 0);
    if (tint !== undefined) u.tint.value.set(tint).multiplyScalar(much);
    else u.tint.value.setScalar(much);
    if (hot !== undefined) u.hot.value.set(hot).multiplyScalar(heat);
    else u.hot.value.setScalar(0);
    if (u.smear) u.smear.value.set(...smear), (u.sweep.value = sweep), (u.white.value = white);
  }
  hide() {
    this.mesh.visible = false;
  }
}

/** pieces that fly: embers and sparks, or splinters of ice from the sheet of words */
class Flight {
  readonly mesh: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  constructor(scene: T.Object3D, order: number, n: number, ice: T.IUniform | null, time: T.IUniform) {
    const rnd = dice(order * 31), g = new T.InstancedBufferGeometry(), seed: number[] = [], cell: number[] = [];
    for (let i = 0; i < n; i++) {
      seed.push(rnd(), rnd(), rnd(), rnd());
      const c = WORDS.splinter(i % 6);
      cell.push(c[0], 1 - c[1] - c[3], c[2], c[3]);
    }
    g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seed), 4));
    g.setAttribute('cell', new T.InstancedBufferAttribute(new Float32Array(cell), 4));
    g.instanceCount = n;
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { t: { value: -1 }, from: { value: new T.Vector4() }, time, ...(ice && { map: ice }) },
      transparent: true, depthTest: false, depthWrite: false, ...(!ice && { blending: T.AdditiveBlending }),
      // from: where they start, how far they fly, how much they fall
      vertexShader: /* glsl */ `
        attribute vec4 seed, cell; uniform float t; uniform vec4 from; varying vec2 vUv, vP; varying float vA;
        void main() {
          float long1 = ${ice ? '0.9 + 0.8 * seed.y' : '0.35 + 0.55 * seed.y'}, life = clamp((t - 0.10 * seed.w * ${ice ? '0.4' : '1.0'}) / long1, 0.0, 1.0), a = seed.x * 6.28318, run = ${ice ? 'life * (0.35 + 0.65 * life) * 1.5' : '1.0 - pow(1.0 - life, 2.2)'};
          vec2 d = vec2(cos(a) * 1.25, sin(a)), p = from.xy + d * (0.10 + run * from.z * (0.45 + 0.8 * seed.z)) - vec2(0.0, from.w * life * life);
          ${ice ? 'float turn = seed.w * 6.28 + life * (seed.y - 0.5) * 9.0, s = (0.05 + 0.13 * seed.z * seed.z) * (0.6 + 3.4 * life * life); vec2 half1 = vec2(s, s * 1.2 * (0.45 + 0.55 * abs(cos(life * 7.0 * seed.x + seed.w * 5.0))));' : 'vec2 way = d * (1.2 - life) - vec2(0.0, from.w * life * 1.6); float turn = atan(-way.x, way.y); vec2 half1 = vec2(0.0045 + 0.004 * seed.w, 0.014 + 0.075 * (1.0 - life));'}
          float n = sin(turn), c = cos(turn); vec2 q = position.xy * half1; p += vec2(c * q.x - n * q.y, n * q.x + c * q.y);
          vA = step(0.0, t) * step(0.0001, life) * ${ice ? 'smoothstep(1.0, 0.75, life)' : 'pow(1.0 - life, 0.7)'};
          vUv = cell.xy + (position.xy * 0.5 + 0.5) * cell.zw; vP = position.xy;
          gl_Position = vA > 0.003 ? vec4(p.x / ${WIDE.toFixed(5)}, p.y, 0.0, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: ice
        ? 'varying vec2 vUv, vP; varying float vA; uniform sampler2D map; void main() { vec4 c = texture2D(map, vUv); gl_FragColor = vec4(c.rgb * c.rgb * vec3(0.75, 0.95, 1.10) + vec3(0.9, 0.22, 0.02) * 0.22 * smoothstep(0.3, 1.0, c.b), c.a * vA);\n#include <colorspace_fragment>\n}'
        : 'varying vec2 vUv, vP; varying float vA; void main() { float a = smoothstep(1.0, 0.0, abs(vP.x) + abs(vP.y) * 0.9); gl_FragColor = vec4(mix(vec3(1.0, 0.32, 0.03), vec3(1.0, 0.9, 0.65), a * a) * a * vA * 1.6, 1.0);\n#include <colorspace_fragment>\n}',
    }));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.visible = false;
    scene.add(this.mesh);
  }
  show(ms: number, x: number, y: number, far: number, fall: number) {
    this.mesh.visible = ms >= 0 && ms < 1900;
    this.mesh.material.uniforms.t.value = ms / 1000;
    this.mesh.material.uniforms.from.value.set(x, y, far, fall);
  }
  hide() {
    this.mesh.visible = false;
  }
}

/** the hub of the dial and its radius; the man's pictures hang on it by the lever's end */
const HUB: [number, number] = [0.64, -0.56], DIAL = 1.02;
/** his three pictures, 1536 x 1024, are mirrored: where the lever's axis meets their edge, pixels from above */
const LEVER = [913, 803, 687], MAN = 0.00152;
/** where the pointer stands for each order: stop, slow, half, full */
const ORDER = [150, 110, 70, 30].map((d) => (d * Math.PI) / 180);
/** after the ship came through: the word lands; the end */
const WORD = BEATS.through + 140;
/** the captain's picture: the lamp is lit after this long; when the lantern has changed she goes, and is gone (ms) */
const LAMP = 460, AFTER = 640, GONE = 860;
/** half height of the window at the first two orders; the third fills the screen */
const WINDOW = [0, 0.70, 0.84, 9];

export class Warnings {
  readonly group = new T.Group();
  /** how much of the screen's furniture is hidden behind a picture, 0 to 1 */
  cover = 0;
  /** seconds and strength of the last blow, for who shakes with it */
  shake = 0;
  /** light thrown on the machine: look (for its colour) and strength */
  readonly glow = { hue: new T.Color(), much: 0, dark: 0 };
  private readonly l;
  private readonly sparks: Flight;
  private readonly shards: Flight;
  private readonly map: Record<'tele' | 'words' | 'room' | 'bow' | 'light', T.IUniform> = { tele: { value: null }, words: { value: null }, room: { value: null }, bow: { value: null }, light: { value: null } };
  private readonly men: (T.Texture | null)[] = [null, null, null];
  private readonly captain: T.IUniform = { value: null };
  private ready = false;
  /** 1; 0 for a player who asked for less motion: the pictures come, but nothing slides, shakes, flies or flashes */
  private readonly live: number;

  constructor(shared: Uniforms, calm: boolean) {
    this.live = calm ? 0 : 1;
    const { group, map } = this, { time, noise, facet } = shared;
    const blank = { value: new T.Texture() };
    for (const k of Object.values(map)) k.value = blank.value;
    this.captain.value = blank.value;
    const picture = (order: number, m: T.IUniform, cell: Cell = ALL) => new Layer(group, order, PICTURE, { map: m, cell: { value: new T.Vector4(...cell) }, smear: { value: new T.Vector2() }, sweep: { value: -9 }, white: { value: 0 }, time });
    const part = (order: number, b: readonly number[]) => picture(order, map.tele, [(b[0] - b[2]) / TELE.size[0], 1 - (b[1] + b[3]) / TELE.size[1], (2 * b[2]) / TELE.size[0], (2 * b[3]) / TELE.size[1]]);
    const light = (order: number, kind: number, add = false) => new Layer(group, order, LIGHT, { kind: { value: kind }, angle: { value: 0 }, time }, add);
    const steam = (order: number) => new Layer(group, order, STEAM, { noise, time });
    this.l = {
      wash: light(47, 1), room: picture(48, map.room), behind: steam(49), dial: part(50, TELE.dial), sector: light(50.2, 0, true), pointer: part(50.4, TELE.pointer),
      gauge: part(49.4, TELE.gauge), needle: part(49.6, TELE.needle), man: picture(51, { value: blank.value }), cap: part(51.4, TELE.cap), rail: part(52.5, TELE.rail), before: steam(53),
      edge0: light(54, 3), edge1: light(54, 3), ice: new Layer(group, 48, ICE, { facet, noise, hits: { value: 0 }, time }), rush: new Layer(group, 48, RUSH, { noise, time }), bow: picture(49, map.bow),
      lens: picture(48.5, map.light), captain: picture(52, this.captain), beam: new Layer(group, 53, BEAM, { noise, way: { value: new T.Vector4() }, grow: { value: 0 }, time }, true),
      word: picture(66, map.words), flash: light(57, 1), halo: light(50.1, 2, true),
      order: part(64, TELE.dial), orderPointer: part(65, TELE.pointer), orderGlow: light(64.5, 0, true),
    };
    this.sparks = new Flight(group, 55, 70, null, time);
    this.shards = new Flight(group, 54, 44, map.words, time);
  }

  /** the pictures, one after another, when the machine can be played already */
  async load(get: (name: string) => Promise<T.Texture>) {
    this.map.tele.value = await get('aurora-telegraph');
    this.map.words.value = await get('aurora-words');
    this.map.room.value = await get('aurora-engine');
    for (let i = 0; i < 3; i++) this.men[i] = await get(`aurora-engineer-${i}`);
    this.map.bow.value = await get('aurora-bow');
    this.map.light.value = await get('aurora-light');
    this.captain.value = await get('aurora-captain-call');
    this.ready = true;
  }

  private hide() {
    for (const l of Object.values(this.l)) l.hide();
    this.sparks.hide();
    this.shards.hide();
    this.cover = this.shake = this.glow.much = this.glow.dark = 0;
  }
  private word(name: 'slow' | 'half' | 'full' | 'light' | 'break', x: number, y: number, wide: number, t: number, gone = 0) {
    const c = WORDS[name], high = (wide * c[3] * 1536) / (c[2] * 2048), { live } = this;
    this.l.word.u.cell.value.set(...c);
    this.l.word.show({ box: [x + 0.8 * live * gone * gone, y, wide / 2, high / 2], size: live ? slam(t) : 1, fade: clamp(t / 50) * (1 - gone), smear: [0.12 * live * gone, 0], sweep: live ? -1.6 + clamp((t - 200) / 520) * 3.4 : -9, white: 0.85 * live * Math.exp(-Math.max(0, t - 150) / 70) * (t > 0 ? 1 : 0) });
  }

  /** `t`: ms since the draw's start; `order`: the last order given, which stays on the small dial; `spot`: where a lantern stands on the screen */
  update(t: number, omen: Omen, order: number, spot: (place: number) => [number, number], full: boolean) {
    this.hide();
    if (!this.ready) return;
    if (omen.step) this.telegraph(t - omen.at, omen);
    const c = omen.changes.find((c) => c.how === 'act');
    if (c) this.call(t - c.at, c, spot(c.place));
    // the order stands on a small dial until the next one
    if (order > 0 && !this.cover) this.small(order, t, full);
  }

  private small(order: number, t: number, full: boolean) {
    const { order: dial, orderPointer, orderGlow } = this.l, x = 1.12, y = -0.70, r = 0.185, a = ORDER[order];
    const box = [x, y, r * 1.03, r * 1.03] as Box;
    dial.show({ box, much: 0.95 });
    orderGlow.u.angle.value = a;
    orderGlow.show({ box: [x, y, r, r], tint: full ? '#ff5a10' : '#58c8ff', much: 0.75 + 0.25 * Math.sin(t / 160) });
    this.pointer(orderPointer, x, y, r / 4.8, a, 1);
  }
  private pointer(l: Layer, x: number, y: number, unit: number, a: number, fade: number, band?: [number, number, number]) {
    const p = TELE.pointer, off = (p[0] - TELE.root) * unit;
    l.show({ box: [x + off, y, p[2] * unit, p[3] * unit], pivot: [-off, 0], turn: a, fade, band });
  }

  private telegraph(t: number, { step, fails }: Omen) {
    const whole = step === 3 && !fails, end = whole ? BEATS.ice : LONG[1];
    if (t < 0 || t >= LONG[fails ? 1 : step]) return;
    if (whole && t >= BEATS.ice) return this.through(t);
    const { l, live } = this, open = live ? out(t / 130) * (1 - (whole ? 0 : smooth((t - end + 170) / 170))) : 1, hit = t - BEATS.strike;
    const high = step === 3 ? mix(0, 1.6, open) : WINDOW[step] * open, slope = 0.10, mid = step === 3 ? 0 : step === 2 ? 0.06 : 0.09;
    const band: [number, number, number] = [mid, high, slope];
    this.cover = open;
    // shaken by the stroke; what is near moves more
    const sx = live * 0.022 * ring(hit, 62, 120) * step * 0.6, sy = live * 0.016 * ring(hit - 12, 48, 130) * step * 0.6;
    this.shake = hit > 0 ? Math.exp(-hit / 160) : 0;
    const slide = live * 0.55 * (1 - out(t / 240)), smear = live * 0.16 * (1 - out(t / 200)), near = 1 + live * 0.035 * clamp(t / end);
    const fallen = fails ? smooth((hit - 420) / 300) : 0, dim = 1 - 0.62 * fallen;
    // the pointer waits at the last order, strikes the next one and trembles there; or falls all the way back
    const from = ORDER[step - 1], to = ORDER[step], go = clamp(hit / 110), over = fails ? 0.72 : 1;
    let a = mix(from, to, over * (go < 1 ? go * go : 1)) + (go >= 1 && !fallen ? -0.16 * ring(hit - 110, 78, 110) : 0) + 0.006 * Math.sin(t / 19);
    if (fails && hit > 300) a = mix(mix(from, to, over), ORDER[0], fallen ** 1.5) + 0.12 * ring(hit - 720, 90, 120);
    const lit = go >= 1 ? 1 - fallen : 0;
    l.wash.show({ tint: '#02050f', fade: 0.55 * open });
    l.room.show({ box: [slide * 0.4 + sx * 0.4, sy * 0.4 + 0.02, 1.52 * near, 1.12 * near], band, much: (0.62 + 0.5 * lit * (step / 3)) * dim, hot: '#ff4a08', heat: 0.10 * lit * step });
    l.behind.show({ box: [0.1 + slide, 0.05, 1.7, 1.15], band, fade: 0.55 * dim + 0.2, t: (live * t) / 1000 + step * 7, tint: '#8296b8', hot: '#ff8a3a' });
    const unit = DIAL / 4.8, [hx, hy] = [HUB[0] + slide + sx, HUB[1] + sy];
    const gx = -0.17 + slide * 0.7 + sx * 0.7, gy = 0.27 + sy * 0.7, gu = 0.092;
    if (step > 1) {
      l.gauge.show({ box: [gx, gy, TELE.gauge[2] * gu, TELE.gauge[3] * gu], band, much: dim });
      const push = mix(0.32 * step, 0.30 * step + 0.10, go) * (1 - fallen) + 0.012 * Math.sin(t / 23) * lit, na = ((225 - 270 * clamp(push)) * Math.PI) / 180, n = TELE.needle, no = (n[0] - TELE.pin) * gu;
      l.needle.show({ box: [gx + no, gy, n[2] * gu, n[3] * gu], pivot: [-no, 0], turn: na, band, much: dim });
    }
    l.dial.show({ box: [hx, hy, TELE.dial[2] * unit, TELE.dial[3] * unit], band, much: dim * (0.9 + 0.2 * lit), smear: [smear * 0.6, 0], sweep: hit > 0 && !fails ? -1 + hit / 260 : -9 });
    l.sector.u.angle.value = to;
    l.sector.show({ box: [hx, hy, DIAL, DIAL], band, tint: step === 3 ? '#ff4a08' : step === 2 ? '#2f6bff' : '#38b8ff', much: 1.1, fade: lit * (0.55 + 0.45 * Math.exp(-Math.max(0, hit - 110) / 300)) });
    l.halo.show({ box: [hx + 0.75 * DIAL * Math.cos(to), hy + 0.75 * DIAL * Math.sin(to), 0.75, 0.75], band, tint: step === 3 ? '#ff6a18' : '#58a8ff', fade: lit * (0.12 * step + 0.9 * Math.exp(-Math.max(0, hit - 110) / 130)) });
    this.pointer(l.pointer, hx, hy, unit, a, 1, band);
    // the man throws the lever: he leans into it, then gives with the stroke
    const pose = fails ? 1 : step - 1, man = this.men[pose]!, lean = hit < 0 ? 0.020 * smooth(t / BEATS.strike) : fails ? -0.02 * go + 0.05 * fallen : 0.020 - 0.028 * out(hit / 110) - 0.010 * ring(hit - 110, 90, 140), w = 768 * MAN, h = 512 * MAN;
    l.man.u.map.value = man;
    (l.man.u.cell.value as T.Vector4).set(1, 0, -1, 1);
    const mx = hx - w, my = hy + (LEVER[pose] - 512) * MAN;
    l.man.show({ box: [mx + slide * 0.5, my, w, h], pivot: [w, (512 - LEVER[pose]) * MAN], turn: lean, band, smear: [-smear, 0], much: dim * (0.94 + 0.10 * lit), hot: '#ff5a10', heat: 0.10 * lit * (step / 3) + 0.35 * Math.exp(-Math.abs(hit - 110) / 90) * (fails ? 0 : 1) });
    l.cap.show({ box: [hx, hy, TELE.cap[2] * unit, TELE.cap[3] * unit], band, turn: -a * 0.5, much: dim });
    l.rail.show({ box: [-0.45 + slide * 1.3 + sx * 1.5, -0.86 + sy * 1.5, 1.95, 0.566], band, much: dim * (0.8 + 0.3 * lit), smear: [smear, 0] });
    l.before.show({ box: [0.0 + slide, -0.35, 1.8, 0.75 + 0.25 * step * 0.5], band, fade: clamp(0.15 + lit * 0.18 * step + fallen * 0.9), t: (live * t) / 700 + 3, tint: '#a8b4cc', hot: fails ? '#8a90a0' : '#ff9a48' });
    if (live && hit > 100 && !fails) this.sparks.show(hit - 100, hx + 0.68 * DIAL * Math.cos(to), hy + 0.68 * DIAL * Math.sin(to), 0.35 + 0.25 * step, 0.7);
    if (step < 3) for (const [e, s] of [[l.edge0, 1], [l.edge1, -1]] as const) e.show({ box: [0, mid + s * high, 1.45, 0.022], turn: Math.atan(slope), tint: '#f2f8ff', hot: step === 2 ? '#2a5cff' : '#1c90d8', fade: open });
    if (!fails) this.word((['slow', 'half', 'full'] as const)[step - 1], step === 3 ? 0.34 : 0.58, step === 3 ? 0.20 : 0.23, step === 3 ? 1.92 : 1.36, hit - 90, whole ? 0 : smooth((t - end + 190) / 170));
    this.glow.hue.set(step === 3 ? '#ff4408' : '#2a8cff');
    this.glow.much = lit * (0.35 + 0.2 * step) * open;
    this.glow.dark = open * (hit < 0 ? 0.55 : fallen * 0.8);
    if (live && !fails && step === 3) l.flash.show({ tint: '#ffb060', fade: 0.30 * Math.exp(-Math.abs(hit - 110) / 60) });
  }

  /** the ship comes through the ice */
  private through(t: number) {
    const { l, live } = this, u = t - BEATS.through, last = BEATS.blows.filter((b) => t >= b).length, blow = last ? t - BEATS.blows[last - 1] : 1e3;
    this.cover = 1;
    const shake = Math.exp(-Math.max(0, u < 0 ? blow : u) / 150) * (last ? live : 0), sx = 0.03 * shake * Math.sin(t * 0.13), sy = 0.026 * shake * Math.sin(t * 0.171 + 1);
    this.shake = shake;
    this.glow.hue.set('#ff4408');
    if (u < 0) {
      l.ice.u.hits.value = live ? last : Math.min(2, last); // the third fills the screen with light
      l.ice.show({ box: [sx, sy, WIDE * (1.06 + 0.03 * last), 1.06 + 0.03 * last], t: live ? blow / 1000 : 1, fade: 1 });
      if (last && live) this.sparks.show(blow, 0.05, 0.02, 0.35 + 0.2 * last, 0.6);
      this.glow.much = last * 0.22 + 0.5 * shake;
      this.glow.dark = last ? 0 : 1;
      return;
    }
    // one white flash, gone in 0.15 s; then fire, the bow and the word
    const leave = smooth((t - LONG[3] + 330) / 330), come = live ? out(u / 260) : 1, grow = mix(0.45, 1, come) * (1 + live * (0.05 * clamp(u / 1600) + 0.35 * leave));
    l.rush.show({ t: live ? u / 1000 : 0.5, fade: 1 - leave });
    l.bow.show({ box: [0.02 + sx, 0.02 + sy, WIDE * 1.08, 1.08], pivot: [0, -0.45], size: grow, fade: clamp(u / 40) * (1 - leave), smear: [0, 0.10 * (1 - come)], much: 0.86 });
    l.before.show({ box: [0, -0.55, 1.8, 0.62], fade: 0.6 * (1 - leave), t: (live * u) / 500 + 11, tint: '#a8c8e8', hot: '#4c88c8' });
    if (live) {
      this.shards.show(u, 0, 0.0, 1.35, 0.25);
      this.sparks.show(u - 30, 0, -0.1, 1.2, 0.5);
      l.flash.show({ tint: '#ffffff', fade: u < 40 ? 1 : Math.exp(-(u - 40) / 45) });
    }
    this.word('break', 0.0, -0.30, 1.75, t - WORD, leave);
    this.glow.much = 1 - 0.4 * leave;
  }

  /** the captain has a lantern lit: `t` ms from its change */
  private call(t: number, c: Change, [x, y]: [number, number]) {
    const s = t + CALL;
    if (s < 0 || t > GONE) return;
    const { l, live } = this, come = out(s / 210), gone = smooth((t - AFTER) / (GONE - AFTER)), hue = LAMP_HUES[c.to as Look];
    const beam = s - LAMP, on = clamp(beam / 60), lamp: [number, number] = [-0.02, 0.66];
    this.cover = come * (1 - gone) * 0.9;
    this.shake = t > 0 ? live * Math.exp(-t / 140) : 0;
    const sx = live * 0.012 * ring(t, 60, 120), push = live * (0.95 * (1 - come) + 1.3 * gone * gone);
    l.wash.show({ tint: '#01040c', fade: 0.74 * come * (1 - gone) });
    const r = 0.56;
    l.lens.show({ box: [lamp[0] - 0.02, lamp[1] + 0.02, r * 1.09, r], fade: come * (1 - gone), much: 0.35 + 0.9 * on, hot: '#ff8a20', heat: 0.35 * on + 0.8 * Math.exp(-Math.abs(beam - 40) / 60) });
    l.halo.show({ box: [lamp[0], lamp[1], 0.95, 0.95], tint: '#ff8a24', fade: on * (0.45 + 0.6 * Math.exp(-Math.max(0, beam) / 110)) * (1 - gone) });
    // what the light becomes is not to be seen before the lantern has changed
    l.beam.u.way.value.set(lamp[0], lamp[1], x, y);
    l.beam.u.grow.value = clamp(beam / 90) * 1.04;
    l.beam.show({ fade: on * (t > 0 ? Math.exp(-t / 210) : 0.85 + 0.15 * Math.sin(s / 18)) * (1 - gone) });
    const k = 0.00172, w = 768 * k, h = 512 * k, size = live ? 1.05 - 0.05 * clamp(s / 1400) : 1;
    // her finger ends beside the lantern; she stands behind the rail of the bridge
    l.captain.show({ box: [clamp(x + 1.35, 0.46, 0.58) + push + sx * 1.6, 0.08, w, h], size, pivot: [0.3, 0.3], fade: clamp(s / 60) * (1 - gone), smear: [live * (-0.16 * (1 - come) - 0.2 * gone), 0], much: 0.80 + 0.28 * on, hot: t > 0 ? hue : '#ff7a18', heat: 0.10 * on + 0.45 * Math.exp(-Math.abs(t) / 110) });
    l.rail.show({ box: [-0.78 + sx * 2, -0.92 - live * 0.3 * (1 - come), 2.2, 0.64], fade: 1 - gone, much: 0.55 + 0.35 * on, hot: t > 0 ? hue : '#ff7a18', heat: 0.12 * on });
    this.word('light', -0.70, 0.22, 1.2, s - 190, gone);
    if (t > 0 && live) {
      l.flash.show({ tint: hue, fade: (c.to >= RED ? 0.42 : 0.24) * Math.exp(-t / 150) });
      this.sparks.show(t, x, y, 0.75, 0.6);
    }
    this.glow.hue.copy(t > 0 ? hue : new T.Color('#ff7a18'));
    this.glow.much = (t > 0 ? 1 : 0.45 * on) * (1 - gone);
    this.glow.dark = on ? 0 : 0.7 * come;
  }
}
