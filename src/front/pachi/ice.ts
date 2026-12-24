import * as T from 'three';
import { extend, skin } from '../materials.ts';

/**
 * Broken ice in clear resin (decision 0037). A phone cannot draw many clear layers over each other, and layers
 * without refraction would look like film. So the ice is drawn solid, and each of its faces bends the view to what
 * stands behind it: the LED boards with their posts and screws (`under`), and their light (`glow`). Fissures half way
 * down bend it once more. Where two faces meet the picture behind jumps, as in a real block.
 */
export type V2 = [number, number];
type V3 = [number, number, number];

export function dice(seed: number) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

export class Ice {
  private readonly at: number[] = [];
  private readonly tone: number[] = [];
  private readonly corner: number[] = [];
  readonly random: () => number;

  constructor(seed: number) {
    this.random = dice(seed);
  }

  /** `edges`: which sides are real edges, opposite a, b and c */
  tri(a: V3, b: V3, c: V3, edges = [1, 1, 1], tone = this.random()) {
    this.at.push(...a, ...b, ...c);
    this.tone.push(tone, tone, tone);
    for (let i = 0; i < 3; i++) for (let k = 0; k < 3; k++) this.corner.push(i === k ? 1 : edges[k] ? 0 : 1);
  }

  /** a block with a pointed tip, from `from` to `to`, `flat` times as deep as wide */
  shard(from: V3, to: V3, r: number, sides = 5, flat = 0.8) {
    const a = new T.Vector3(...from);
    const along = new T.Vector3(...to).sub(a);
    const u = new T.Vector3(0, 0, 1).cross(along).normalize();
    const w = along.clone().normalize().cross(u);
    const turn = this.random();
    const ring = (k: number, size: number): V3[] => Array.from({ length: sides }, (_, i) => {
      const t = ((i + turn + this.random() * 0.5) / sides) * Math.PI * 2;
      const p = a.clone().addScaledVector(along, k + (this.random() - 0.5) * 0.16).addScaledVector(u, Math.cos(t) * r * size).addScaledVector(w, Math.sin(t) * r * size * flat);
      return [p.x, p.y, p.z];
    });
    const base = ring(0, 1), shoulder = ring(0.55, 0.78);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      this.tri(base[i], base[j], shoulder[i]);
      this.tri(base[j], shoulder[j], shoulder[i]);
      this.tri(shoulder[i], shoulder[j], to);
    }
  }

  /**
   * A broken crust between two lines of the same number of points. Rows of points run from one to the other, pushed
   * about; `height` says how far each stands out. The rims go down to `foot`.
   */
  crust(inner: V2[], outer: V2[], rows: number, height: (x: number, y: number, across: number, random: () => number) => number, foot: number, shift = 0.32) {
    const n = inner.length;
    // the faces look outwards whichever way the lines run
    const [a, b, c] = [inner[0], outer[0], inner[1]];
    if ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) < 0) [inner, outer] = [inner.slice().reverse(), outer.slice().reverse()];
    const grid: V3[][] = inner.map((p, i) => {
      const q = outer[i];
      return Array.from({ length: rows + 1 }, (_, k) => {
        const rim = k === 0 || k === rows;
        const s = k / rows + (rim ? 0 : ((this.random() - 0.5) * 2 * shift) / rows);
        const near = inner[Math.min(n - 1, i + 1)], back = inner[Math.max(0, i - 1)];
        const slide = rim || i === 0 || i === n - 1 ? 0 : (this.random() - 0.5) * shift;
        const x = p[0] + (q[0] - p[0]) * s + (near[0] - back[0]) * slide;
        const y = p[1] + (q[1] - p[1]) * s + (near[1] - back[1]) * slide;
        return [x, y, height(x, y, s, this.random)];
      });
    });
    const side = (a: V3, b: V3) => {
      const c: V3 = [b[0], b[1], foot], d: V3 = [a[0], a[1], foot];
      this.tri(a, b, c, [1, 0, 1]);
      this.tri(a, c, d, [1, 1, 0]);
    };
    for (let i = 0; i + 1 < n; i++) {
      for (let k = 0; k < rows; k++) {
        const a = grid[i][k], b = grid[i][k + 1], c = grid[i + 1][k + 1], d = grid[i + 1][k];
        if (this.random() < 0.5) (this.tri(a, b, c), this.tri(a, c, d));
        else (this.tri(a, b, d), this.tri(b, c, d));
      }
      side(grid[i + 1][0], grid[i][0]);
      side(grid[i][rows], grid[i + 1][rows]);
    }
  }

  /** moves every point in depth */
  push(to: (x: number, y: number, z: number) => number) {
    for (let i = 0; i < this.at.length; i += 3) this.at[i + 2] = to(this.at[i], this.at[i + 1], this.at[i + 2]);
  }

  geometry(mirror = false) {
    const at = this.at.slice(), corner = this.corner.slice();
    if (mirror) for (let i = 0; i < at.length; i += 9) {
      // turned over: the second and the third point change places, or the faces would look inwards
      const [a, b, c] = [0, 3, 6].map((k) => [-at[i + k], at[i + k + 1], at[i + k + 2]]);
      at.splice(i, 9, ...a, ...c, ...b);
      const e = corner.slice(i, i + 9);
      corner.splice(i, 9, e[0], e[1], e[2], e[6], e[7], e[8], e[3], e[4], e[5]);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
    g.setAttribute('tone', new T.Float32BufferAttribute(this.tone, 1));
    g.setAttribute('corner', new T.Float32BufferAttribute(corner, 3));
    g.computeVertexNormals();
    return g;
  }
}

/** where the light of a chain of LEDs comes from: its path in the frame's millimetres, and what each LED shows */
export interface Behind {
  /** the boards behind, as a picture of `rect` */
  under: T.Texture;
  /** r: place along the chain, 0 to 1; g: the LED's own dot; b: its light on the board */
  glow: T.Texture;
  strip: T.Texture;
  /** x0, y0, width, height in mm */
  rect: T.Vector4;
  /** height of the boards */
  z: number;
  /** light of its own surroundings that gets into it, linear */
  cold?: T.Color;
  /** how far away the lights lie that its cracks mirror, mm */
  stray?: number;
}

/** the light of LEDs along lines, for `Behind.glow`; `reach`: how far it spreads on the boards, mm */
export function glowMap(rect: T.Vector4, paths: V2[][], pitch: number, mm = 2, reach = 17) {
  const w = Math.round(rect.z / mm), h = Math.round(rect.w / mm);
  const data = new Uint16Array(w * h * 4);
  const half = T.DataUtils.toHalfFloat;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const x = rect.x + (i + 0.5) * mm, y = rect.y + (j + 0.5) * mm;
    let near = Infinity, at = 0, dot = 0;
    for (const path of paths) {
      const total = path.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - path[k][0], p[1] - path[k][1]), 0);
      let gone = 0;
      for (let k = 0; k + 1 < path.length; k++) {
        const [ax, ay] = path[k], [bx, by] = path[k + 1];
        const len = Math.hypot(bx - ax, by - ay);
        const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / (len * len)));
        const d = Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
        if (d < near) {
          near = d;
          const s = gone + t * len;
          at = s / total;
          dot = Math.exp(-((d * d + (s - (Math.floor(s / pitch) + 0.5) * pitch) ** 2) / 14));
        }
        gone += len;
      }
    }
    data.set([half(at), half(dot), half(Math.exp(-near / reach)), half(1)], (j * w + i) * 4);
  }
  const map = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  map.minFilter = map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

export function iceResin(b: Behind) {
  const mat = new T.MeshPhysicalMaterial({ color: '#9fb6cf' });
  skin(mat);
  // cut faces mirror as much as their refractive index gives, or they would pass for painted ones
  mat.specularIntensity = 1;
  const before = extend(mat);
  mat.onBeforeCompile = (shader, renderer) => {
    before(shader, renderer);
    Object.assign(shader.uniforms, { iceUnder: { value: b.under }, iceGlow: { value: b.glow }, iceStrip: { value: b.strip }, iceRect: { value: b.rect }, iceZ: { value: b.z }, iceCold: { value: b.cold ?? new T.Color(0.02, 0.04, 0.07) }, iceStray: { value: b.stray ?? 46 } });
    shader.vertexShader = 'attribute float tone; attribute vec3 corner; varying vec3 vCorner; varying vec3 vIce; varying float vTone;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vTone = tone; vCorner = corner; vIce = (modelMatrix * vec4(position, 1.0)).xyz;');
    shader.fragmentShader = /* glsl */ `
      varying vec3 vCorner; varying vec3 vIce; varying float vTone;
      uniform sampler2D iceUnder, iceGlow, iceStrip;
      uniform vec4 iceRect; uniform vec3 iceCold; uniform float iceZ, iceStray;
      float iceHash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      // fissures: uneven triangles; the way each one tilts, and how near its edge is
      vec3 fissure(vec2 p) {
        p = mat2(0.79, -0.61, 0.5, 0.91) * p;
        p += 0.35 * vec2(sin(p.y * 1.7), sin(p.x * 1.3 + 2.0));
        vec2 cell = floor(p), f = fract(p);
        float upper = step(1.0, f.x + f.y);
        float edge = min(min(min(f.x, f.y), min(1.0 - f.x, 1.0 - f.y)), abs(f.x + f.y - 1.0) * 0.7);
        return vec3(iceHash(cell + upper * 37.0), iceHash(cell + upper * 37.0 + 11.0), edge);
      }
      vec3 iceLight(vec2 at) {
        vec2 uv = (at - iceRect.xy) / iceRect.zw;
        vec4 g = texture2D(iceGlow, uv);
        vec3 led = texture2D(iceStrip, vec2(g.r, 0.5)).rgb;
        vec3 board = texture2D(iceUnder, uv).rgb;
        float power = max(led.r, max(led.g, led.b));
        return board * (vec3(0.012, 0.024, 0.05) + led * g.b * 1.25) + mix(led, vec3(power), 0.22) * g.g * 1.5;
      }
    ` + shader.fragmentShader.replace('#include <normal_fragment_maps>', /* glsl */ `
      #include <normal_fragment_maps>
      // a broken face is never quite flat: a lamp mirrored in it is a streak, not a white triangle
      normal = normalize(normal + 0.04 * vec3(sin(vIce.y * 0.09 + vIce.x * 0.05 + vTone * 40.0), sin(vIce.x * 0.1 - vIce.y * 0.04 + vTone * 70.0), 0.0));
    `).replace('#include <emissivemap_fragment>', /* glsl */ `
      #include <emissivemap_fragment>
      vec3 iceN = inverseTransformDirection(normal, viewMatrix);
      vec3 iceV = normalize(cameraPosition - vIce);
      float facing = saturate(dot(iceN, iceV));
      vec3 bent = refract(-iceV, iceN, 1.0 / 1.45);
      float deep = max(4.0, vIce.z - iceZ);
      vec2 slope = bent.xy / max(0.35, -bent.z);
      vec2 middle = vIce.xy + slope * deep * 0.45;
      vec3 f1 = fissure(middle / 27.0);
      vec3 f2 = fissure(middle / 12.0 + 40.0);
      vec2 turn = (f1.xy - 0.5) * 0.9 + (f2.xy - 0.5) * 0.22;
      vec2 at = middle + (slope + turn) * deep * 0.55;
      vec3 seen = iceLight(at);
      // the far side of a crack mirrors another part of the lights
      vec3 thrown = iceLight(middle + ((f2.yx - 0.5) - iceN.xy * 0.48) * iceStray);
      float crack = 1.0 - smoothstep(0.0, 0.05 + 1.4 * fwidth(f1.z), f1.z);
      float flash = step(0.72, f1.x) * pow(facing, 2.0);
      float frost = smoothstep(0.62, 0.95, vTone);
      vec3 inside = mix(seen, thrown, 0.25 + 0.4 * flash);
      // frosted faces scatter it all
      vec2 here = (vIce.xy - iceRect.xy) / iceRect.zw;
      vec4 g0 = texture2D(iceGlow, here);
      vec3 led0 = texture2D(iceStrip, vec2(g0.r, 0.5)).rgb;
      inside = mix(inside, led0 * g0.b * 0.55 + vec3(0.008, 0.018, 0.036), 0.75 * frost);
      inside += iceCold * (0.12 + 0.5 * f1.x * f2.y) * (0.35 + 1.5 * vTone * vTone);
      inside *= mix(vec3(1.0), vec3(0.4, 0.78, 1.0), saturate(deep / 45.0));
      float near = min(vCorner.x, min(vCorner.y, vCorner.z));
      float line = 1.0 - smoothstep(0.0, 0.012 + 1.0 * fwidth(near), near);
      totalEmissiveRadiance += inside * (0.75 + 0.35 * f2.x) + inside * 0.18 * line + (led0 * g0.b * 0.6 + iceCold * 0.6) * (0.24 * line + 0.16 * crack * (1.0 - frost));
      // clear faces have hardly a colour of their own; what lights the room lies on them as gloss
      diffuseColor.rgb *= vec3(0.5, 0.75, 1.0) * (0.03 + 0.13 * frost + 0.05 * line);
    `);
  };
  return mat;
}

/** the colours a chain of LEDs shows; linear light */
export class Strip {
  readonly map: T.DataTexture;
  private readonly data: Uint16Array;
  readonly count: number;
  constructor(count: number) {
    this.count = count;
    this.data = new Uint16Array(count * 4).fill(T.DataUtils.toHalfFloat(1));
    this.map = new T.DataTexture(this.data, count, 1, T.RGBAFormat, T.HalfFloatType);
    this.map.minFilter = this.map.magFilter = T.LinearFilter;
  }
  set(color: (at: number, out: T.Color) => void) {
    const c = new T.Color();
    for (let i = 0; i < this.count; i++) {
      color((i + 0.5) / this.count, c);
      this.data[i * 4] = T.DataUtils.toHalfFloat(c.r);
      this.data[i * 4 + 1] = T.DataUtils.toHalfFloat(c.g);
      this.data[i * 4 + 2] = T.DataUtils.toHalfFloat(c.b);
    }
    this.map.needsUpdate = true;
  }
}
