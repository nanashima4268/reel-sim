import * as T from 'three';
import { type Look, LOOKS, type Omen, RED } from '../../../engine/pachi/omen.ts';
import { cardMaterial, cards } from './cards.ts';
import { dice } from './dice.ts';
import { LAMPS, PARTS } from './sheet.ts';

/**
 * The held balls (decision 0045): ship's lanterns on a slab of ice, the ball being drawn on a stand beside it. The lanterns are
 * path-traced twice, by the studio's light and by their own (tools/blender/lcd_lamps.py), so that a flame can be low, breathe,
 * flicker and flare here. Times are those measured on three machines (docs/research/pachinko-omens.md). It is told looks only.
 */
/** where the shelf lies, and the feet of the lanterns on it and on the stand */
const SHELF = -1.035, FOOT = SHELF + 0.028, STAND_FOOT = SHELF + 0.075, STAND = 0.02;
const cup = (i: number) => -0.36 - i * 0.235;
/** the size of the sheet's unit on the screen, and how much larger the lantern on the stand is (measured: 1.35) */
const UNIT = 0.0765, LARGE = 1.36;
/** the row begins to move up this long after the start, and takes this long (ms) */
const SHIFT = 400;
/** a blinking lantern: once in half a second (measured on two machines) */
const BLINK = 500;
/** before a change the flame swells for this long; the flash; the new lantern settles */
const CHARGE = 420, FLASH = 110, SETTLE = 480;

export const LAMP_HUES = ['#a8d0ff', '#cfe4ff', '#1e6bff', '#20e05a', '#ff2414', '#ffb020', '#ffffff'].map((c) => new T.Color(c));
/** which picture of the sheet a look has: a blinking lantern is the plain one */
const picture = (look: Look) => Math.max(0, look - 1);

interface Lamp {
  look: Look;
  /** where it comes from and goes to (0 to 3 on the shelf, -1 the stand), and since when */
  from: number;
  to: number;
  since: number;
  born: number;
  seed: number;
  change: { at: number; from: Look; to: Look; act: boolean } | null;
  /** the draw is over: it goes out */
  out: number;
}
const clamp = (x: number) => Math.max(0, Math.min(1, x));
const smooth = (x: number) => clamp(x) ** 2 * (3 - 2 * clamp(x));
const past = (x: number) => { const t = clamp(x) - 1; return 1 + 2.4 * t ** 3 + 1.4 * t ** 2; };

const QUADS = 6;
/** sparks, rays and rings of one lantern that changes */
const SPARKS = 46;

export class Shelf {
  readonly group = new T.Group();
  private readonly lamps: Lamp[] = [];
  private present: Lamp | null = null;
  private gone: Lamp | null = null;
  private count = 0;
  private readonly calm: boolean;
  private readonly pos = new Float32Array(QUADS * 12);
  private readonly uv = new Float32Array(QUADS * 8);
  private readonly state = new Float32Array(QUADS * 16);
  private readonly tone = new Float32Array(QUADS * 12);
  private readonly mesh: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly glow: T.Mesh<T.BufferGeometry, T.ShaderMaterial>;
  private readonly burst: T.Mesh<T.InstancedBufferGeometry, T.ShaderMaterial>;
  readonly map: T.IUniform = { value: new T.Texture() };
  /** the strongest light on the shelf now: its colour and strength 0 to 1, for the frame's lamps and the water */
  readonly flare = { look: 0 as Look, much: 0, act: false };

  constructor(shared: Record<string, T.IUniform>, calm: boolean) {
    this.calm = calm;
    const u = { ...shared, fade: { value: 1 }, sweep: { value: -9 }, spread: { value: 1 }, spin: { value: 0 }, deep1: { value: new T.Color('#07407e') }, bright: { value: new T.Color('#48a4e6') } };
    const shelf = new T.Mesh(cards([
      { cell: PARTS.shelf, at: [(cup(0) + cup(3)) / 2, SHELF - 0.008, 0], high: 0.205, tint: 0.92, dim: 0.25 },
      { cell: PARTS.stand, at: [STAND, SHELF - 0.012, 0], high: 0.205, tint: 0.92, dim: 0.25 },
      { cell: PARTS.cradle, at: [STAND, SHELF + 0.052, 0], high: 0.105 },
    ]), cardMaterial(u));
    shelf.renderOrder = 60;
    const g = new T.BufferGeometry();
    for (const [name, a, n] of [['position', this.pos, 3], ['uv', this.uv, 2], ['state', this.state, 4], ['tone', this.tone, 3]] as const) g.setAttribute(name, new T.BufferAttribute(a, n).setUsage(T.DynamicDrawUsage));
    g.setIndex(Array.from({ length: QUADS }, (_, i) => [0, 1, 2, 0, 2, 3].map((k) => i * 4 + k)).flat());
    const flat = { transparent: true, depthTest: false, depthWrite: false } as const;
    const place = 'gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);';
    this.mesh = new T.Mesh(g, new T.ShaderMaterial({
      uniforms: { map: this.map, time: shared.time }, ...flat,
      vertexShader: `attribute vec4 state; attribute vec3 tone; varying vec2 vUv; varying vec4 vS; varying vec3 vT; void main() { vUv = uv; vS = state; vT = tone; ${place} }`,
      // state: the flame, how white it is with heat, how solid, the light that falls on it
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vS; varying vec3 vT; uniform sampler2D map;
        void main() {
          vec4 body = texture2D(map, vUv), lit = texture2D(map, vUv - vec2(0.0, 0.5));
          float a = max(body.a, lit.a);
          vec3 o = body.rgb * body.a * vS.w + lit.rgb * lit.a * vS.x;
          o = mix(o, (vT * 0.6 + 0.9) * a, vS.y);
          gl_FragColor = vec4(o / max(a, 0.001), a * vS.z);
          #include <colorspace_fragment>
        }`,
    }));
    // the light in the air round each, seen through the ice and on the slab
    const gg = new T.BufferGeometry();
    const wide = new Float32Array(QUADS * 12);
    gg.setAttribute('position', new T.BufferAttribute(wide, 3).setUsage(T.DynamicDrawUsage));
    gg.setAttribute('uv', new T.Float32BufferAttribute(Array.from({ length: QUADS }, () => [-1, -1, 1, -1, 1, 1, -1, 1]).flat(), 2));
    for (const [name, n] of [['state', 4], ['tone', 3]] as const) gg.setAttribute(name, g.getAttribute(name) && new T.BufferAttribute(name === 'state' ? this.state : this.tone, n).setUsage(T.DynamicDrawUsage));
    gg.setIndex(g.getIndex());
    this.glow = new T.Mesh(gg, new T.ShaderMaterial({
      uniforms: { time: shared.time }, ...flat, blending: T.AdditiveBlending,
      vertexShader: `attribute vec4 state; attribute vec3 tone; varying vec2 vUv; varying vec4 vS; varying vec3 vT; void main() { vUv = uv; vS = state; vT = tone; ${place} }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying vec4 vS; varying vec3 vT;
        void main() {
          float r = length(vUv), k = pow(max(0.0, 1.0 - r), 2.4), foot = exp(-pow((vUv.y + 0.46) * 9.0, 2.0)) * pow(max(0.0, 1.0 - abs(vUv.x)), 1.6);
          gl_FragColor = vec4((vT * (k * 0.55 + foot * 0.45) + vec3(1.0) * k * k * 0.25 * vS.y) * vS.x * vS.z, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    // one lantern at a time bursts: light drawn in, then a ring, a pillar and splinters thrown out
    const rnd = dice(4711), q = new T.InstancedBufferGeometry(), seed: number[] = [], sort: number[] = [];
    for (let i = 0; i < SPARKS; i++) seed.push(rnd(), rnd(), rnd(), rnd()), sort.push(i < 12 ? 0 : i < 42 ? 1 : i < 44 ? 2 : i === 44 ? 3 : 4);
    q.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    q.setIndex([0, 1, 2, 0, 2, 3]);
    q.setAttribute('seed', new T.InstancedBufferAttribute(new Float32Array(seed), 4));
    q.setAttribute('sort', new T.InstancedBufferAttribute(new Float32Array(sort), 1));
    q.instanceCount = SPARKS;
    this.burst = new T.Mesh(q, new T.ShaderMaterial({
      uniforms: { noise: shared.noise, at: { value: new T.Vector2() }, t: { value: 9 }, big: { value: 1 }, tone: { value: new T.Color() }, strong: { value: 0 }, many: { value: 0 } }, ...flat, blending: T.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec4 seed; attribute float sort; uniform vec2 at; uniform float t, big, strong; varying vec2 vUv; varying float vA, vKind, vSeed;
        void main() {
          vec2 half1 = vec2(0.0), p = at; float turn = 0.0; vA = 0.0; vKind = sort; vSeed = seed.x;
          if (sort < 0.5) {
            // drawn in: needles of light that run to the lantern
            float life = clamp((t + 0.42 - seed.y * 0.16) / 0.26, 0.0, 1.0), a = seed.x * 6.28318, r = mix(0.55, 0.05, life * life) * big;
            p += vec2(cos(a), sin(a)) * r; turn = a + 1.5708; half1 = vec2(0.006, 0.075 * (1.0 - 0.5 * life)) * big; vA = sin(life * 3.14159) * 0.9 * step(t, 0.05);
          } else if (sort < 1.5) {
            // splinters thrown out, falling
            float life = clamp(t / (0.40 + 0.45 * seed.y), 0.0, 1.0), a = seed.x * 6.28318, run = 1.0 - pow(1.0 - life, 2.4);
            vec2 d = vec2(cos(a), sin(a) * 0.9 + 0.25); p += d * run * (0.22 + 0.55 * seed.z) * big * (1.0 + 0.5 * strong) - vec2(0.0, 0.32 * life * life);
            d.y -= life * 0.8; turn = atan(-d.x, d.y); half1 = vec2(0.008 + 0.008 * seed.w, 0.02 + 0.07 * (1.0 - life)) * (0.8 + 0.4 * strong); vA = step(0.0, t) * pow(1.0 - life, 0.8) * 1.4;
          } else if (sort < 2.5) {
            // two rings, the second a little later
            float life = clamp((t - 0.09 * step(43.0, float(gl_InstanceID))) / 0.42, 0.0, 1.0); half1 = vec2(0.10 + 0.55 * (1.0 - pow(1.0 - life, 3.0))) * big; vA = step(0.001, life) * (1.0 - life) * 0.8; vSeed = life;
          } else if (sort < 3.5) {
            // a pillar of light over the strong colours
            float life = clamp(t / 0.75, 0.0, 1.0); half1 = vec2(0.10 * big * (1.0 - 0.7 * life), 1.6); p.y += 1.35; vA = step(0.0, t) * strong * pow(1.0 - life, 1.4) * 0.9;
          } else {
            // the flash itself
            half1 = vec2(0.62, 0.62) * big * (0.75 + 0.5 * strong); vA = t < 0.0 ? pow(clamp(1.0 + t / 0.42, 0.0, 1.0), 3.0) * 0.55 : exp(-t * 13.0) * 1.25;
          }
          float n = sin(turn), k = cos(turn); vec2 q = position.xy * half1; vUv = position.xy;
          p += vec2(k * q.x - n * q.y, n * q.x + k * q.y);
          gl_Position = vA > 0.003 ? projectionMatrix * modelViewMatrix * vec4(p, 0.02, 1.0) : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying float vA, vKind, vSeed; uniform sampler2D noise; uniform vec3 tone; uniform float t, many;
        vec3 wheel(float h) { return clamp(abs(fract(h + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0); }
        void main() {
          float r = length(vUv), a = 0.0, white = 0.0;
          if (vKind < 1.5) { a = smoothstep(1.0, 0.1, abs(vUv.x) + abs(vUv.y) * 0.9); white = a * a * 0.8; }
          else if (vKind < 2.5) { float n = texture2D(noise, vec2(atan(vUv.y, vUv.x) * 0.318, vSeed * 0.2)).g; a = exp(-pow((r - 0.86) * mix(11.0, 19.0, n), 2.0)) * (0.4 + n) * step(r, 1.0); white = 0.25; }
          else if (vKind < 3.5) { float n = texture2D(noise, vec2(vUv.x * 0.2, vUv.y * 0.12 - t * 0.9)).b; a = exp(-vUv.x * vUv.x * 5.0) * smoothstep(1.0, 0.2, vUv.y) * (0.55 + 0.7 * n) * step(abs(vUv.x), 1.0); white = exp(-vUv.x * vUv.x * 40.0) * 0.6; }
          else { a = pow(max(0.0, 1.0 - r), 1.9) + 0.6 * exp(-abs(vUv.y) * 34.0) * pow(max(0.0, 1.0 - abs(vUv.x)), 2.0); white = pow(max(0.0, 1.0 - r), 3.0); }
          vec3 c = mix(tone, wheel(vSeed + r * 0.4), many);
          gl_FragColor = vec4(mix(c, vec3(1.0), clamp(white, 0.0, 1.0)) * a * vA, 1.0);
          #include <colorspace_fragment>
        }`,
    }));
    this.glow.renderOrder = 61;
    this.mesh.renderOrder = 62;
    this.burst.renderOrder = 63;
    for (const m of [this.mesh, this.glow, this.burst]) m.frustumCulled = false;
    this.group.add(shelf, this.glow, this.mesh, this.burst);
  }

  async load(base: string) {
    const map = await new T.TextureLoader().loadAsync(`${base}aurora-lamps.webp`);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    this.map.value = map;
  }

  /** a ball has gone in and waits */
  hold(look: Look, now: number) {
    const to = this.lamps.length;
    this.lamps.push({ look, from: to, to, since: -1e9, born: now, seed: this.count++ * 1.7, change: null, out: 0 });
  }
  /** the foremost goes to the stand, the others move up; `omen` tells which will change, and when */
  start(omen: Omen, now: number) {
    if (this.present && !this.present.out) this.present.out = now - 1000;
    this.gone = this.present;
    for (const c of omen.changes) if (this.lamps[c.place]) this.lamps[c.place].change = { at: now + c.at, from: c.from, to: c.to, act: c.how === 'act' };
    this.present = this.lamps.shift() ?? { look: 0, from: 0, to: 0, since: 0, born: -1e9, seed: 0, change: null, out: 0 };
    [this.present, ...this.lamps].forEach((l, i) => ((l.from = i), (l.to = i - 1), (l.since = now)));
  }
  /** the draw is over: the flame on the stand dies */
  stop(now: number) {
    if (this.present) this.present.out = now;
  }
  /** nothing is foretold of those that wait any more */
  plain() {
    for (const l of this.lamps) (l.look = 0), (l.change = null);
  }
  /** as many as wait, for balls that were not told one by one */
  match(n: number, now: number) {
    while (this.lamps.length < n) this.hold(0, now - 1000);
    this.lamps.length = Math.min(this.lamps.length, n);
  }

  /** the middle of the lantern at a place (0 the stand, 1 to 4 the shelf), for what shines on it */
  spot(place: number): [number, number] {
    return place ? [cup(place - 1), FOOT + 1.5 * UNIT] : [STAND, STAND_FOOT + 1.5 * UNIT * LARGE];
  }

  update(now: number) {
    const live = this.calm ? 0 : 1;
    this.flare.much = 0;
    let bursting: { l: Lamp; t: number; x: number; y: number; k: number } | null = null;
    let q = 0;
    const show = (l: Lamp) => {
      const go = this.calm ? 1 : clamp((now - l.since) / SHIFT), way = smooth(go);
      const at = (i: number): [number, number, number] => (i < 0 ? [STAND, STAND_FOOT, LARGE] : [cup(i), FOOT, 1]);
      const [a, b] = [at(l.from), at(l.to)];
      let [x, y, k] = [a[0] + (b[0] - a[0]) * way, a[1] + (b[1] - a[1]) * way, a[2] + (b[2] - a[2]) * way];
      // to the stand it hops, along the shelf it glides
      if (l.to < 0 && go < 1) y += 0.13 * Math.sin(go * Math.PI);
      const age = now - l.born, come = clamp(age / 260);
      y += live * (0.16 * (1 - past(come)) * (come < 1 ? 1 : 0));
      let look = l.look, white = 0.9 * (1 - clamp(age / 220)) ** 2, flame = 1, solid = clamp(age / 60);
      const c = l.change;
      if (c) {
        const t = now - c.at;
        look = t < 0 ? c.from : c.to;
        if (t > SETTLE + 700) (l.look = c.to), (l.change = null);
        if (t > -CHARGE) {
          const charge = clamp(1 + t / CHARGE);
          if (t < 0) {
            flame += 2.4 * charge * charge;
            white = Math.max(white, 0.75 * charge ** 4);
            x += live * 0.006 * charge * Math.sin(now * 0.11);
            k *= 1 + 0.06 * charge;
          } else {
            white = Math.max(white, t < FLASH ? 1 : Math.exp(-(t - FLASH) / 130));
            flame += 1.6 * Math.exp(-t / 260);
            const s = clamp(t / SETTLE);
            k *= 1 + live * (0.55 * (1 - past(clamp(s * 1.7))) + 0.10 * Math.exp(-t / 160));
          }
          if (t > -CHARGE && t < 900 && (!bursting || c.to >= bursting.l.look)) bursting = { l, t, x, y, k };
          const much = t < 0 ? 0.5 * charge ** 2 : Math.exp(-t / (c.to >= RED ? 620 : 300));
          if (much > this.flare.much) (this.flare.much = much), (this.flare.look = t < 0 ? c.from : c.to), (this.flare.act = c.act);
        }
      }
      // the flame: low in a plain lantern, breathing in a coloured one, beating in the blinking one
      if (LOOKS[look] === 'blink') { const p = ((now + l.seed * 90) % BLINK) / BLINK; const beat = p < 0.22 ? 1 : Math.exp(-(p - 0.22) * 9); flame *= 0.3 + 1.7 * beat; white = Math.max(white, 0.22 * beat * live); }
      else flame *= look < 1 ? 0.75 : 1 + live * 0.14 * Math.sin(now / 260 + l.seed) + live * 0.05 * Math.sin(now / 73 + l.seed * 3);
      if (l.out) { const p = clamp((now - l.out) / 220); flame *= (1 - p) ** 2; solid *= 1 - smooth((now - l.out - 90) / 170); y += 0.03 * p * live; }
      const i = picture(look), u = UNIT * k, w = LAMPS.wide[i], x0 = LAMPS.wide.slice(0, i).reduce((s, v) => s + v, 0);
      // measured: each sways about once a second
      const sway = live * 0.035 * Math.sin((now / 1000) * 6.283 + l.seed) * (l.to < 0 ? 0.6 : 1);
      const [W, H] = LAMPS.size, tall = H / 2 / LAMPS.unit;
      const y0 = y - LAMPS.foot * u;
      const corner = (j: number, dx: number, dy: number) => { this.pos.set([x + dx * u + sway * dy * u * 0.35, y0 + dy * u, 0], q * 12 + j * 3); };
      corner(0, -w / 2, 0), corner(1, w / 2, 0), corner(2, w / 2, tall), corner(3, -w / 2, tall);
      this.uv.set([x0 * LAMPS.unit / W, 0.5, (x0 + w) * LAMPS.unit / W, 0.5, (x0 + w) * LAMPS.unit / W, 1, x0 * LAMPS.unit / W, 1], q * 8);
      const [r, gx, gy] = [0.30 * k * (0.8 + 0.12 * i) * (0.85 + 0.15 * Math.min(3, flame)), x, y + 1.35 * u];
      (this.glow.geometry.getAttribute('position') as T.BufferAttribute).array.set([gx - r, gy - r, 0, gx + r, gy - r, 0, gx + r, gy + r, 0, gx - r, gy + r, 0], q * 12);
      const hue = LAMP_HUES[look];
      for (let j = 0; j < 4; j++) this.state.set([flame, white, solid, 0.8 + 0.35 * white], q * 16 + j * 4), this.tone.set([hue.r, hue.g, hue.b], q * 12 + j * 3);
      q++;
    };
    if (this.gone?.out && now - this.gone.out < 300) show(this.gone);
    if (this.present && !(this.present.out && now - this.present.out > 300)) show(this.present);
    for (const l of [...this.lamps].reverse()) if (q < QUADS) show(l);
    for (const m of [this.mesh, this.glow]) {
      m.geometry.setDrawRange(0, q * 6);
      for (const n of m === this.mesh ? ['position', 'uv', 'state', 'tone'] : ['position', 'state', 'tone']) m.geometry.getAttribute(n).needsUpdate = true;
    }
    const b = bursting as { l: Lamp; t: number; x: number; y: number; k: number } | null, u = this.burst.material.uniforms;
    this.burst.visible = !!b && !this.calm;
    if (b) {
      const to = b.t < 0 ? b.l.change!.to : (b.l.change?.to ?? b.l.look);
      u.at.value.set(b.x, b.y + 1.35 * UNIT * b.k);
      u.t.value = b.t / 1000;
      u.big.value = 0.62 + 0.16 * to * 0.6;
      u.strong.value = to >= RED ? 1 : to > 2 ? 0.35 : 0;
      u.many.value = LOOKS[to] === 'rainbow' && b.t > 0 ? 1 : 0;
      // before the flash nobody can tell the new colour from the light that is drawn in
      u.tone.value.copy(b.t < 0 ? LAMP_HUES[b.l.change!.from] : LAMP_HUES[to]);
    }
  }
}
