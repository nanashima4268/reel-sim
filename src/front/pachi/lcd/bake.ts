import * as T from 'three';

/**
 * Patterns that would cost too much on every frame are drawn once into textures, at the LCD's first picture. The programs
 * are built with all others (`views`), so that nothing waits for them then.
 */
export const HASH = /* glsl */ `
  float hash(vec2 p) { vec3 q = fract(p.xyx * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
  vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 71.7)); }`;
/** noise that repeats after `n` cells */
const TILE = /* glsl */ `
  ${HASH}
  float pn(vec2 p, float n) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    vec2 a = mod(i, n), b = mod(i + 1.0, n);
    return mix(mix(hash(a), hash(vec2(b.x, a.y)), f.x), mix(hash(vec2(a.x, b.y)), hash(b), f.x), f.y);
  }
  float fbm(vec2 u, float n) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 6; i++) { s += a * pn(u * n + float(i) * 17.0 * 0.0, n); n *= 2.0; a *= 0.5; }
    return s;
  }
  /** x: distance to the nearest border, y: a number of the cell, z: distance to its point */
  vec3 cells(vec2 p, float n, float uneven) {
    vec2 i = floor(p), f = fract(p), near = vec2(0.0), to = vec2(0.0); float d = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y));
      vec2 r = g + 0.5 + uneven * (hash2(mod(i + g, n)) - 0.5) - f;
      float l = dot(r, r);
      if (l < d) { d = l; to = r; near = g; }
    }
    float e = 9.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      vec2 g = near + vec2(float(x), float(y));
      vec2 r = g + 0.5 + uneven * (hash2(mod(i + g, n)) - 0.5) - f;
      if (dot(to - r, to - r) > 1e-5) e = min(e, dot(0.5 * (to + r), normalize(r - to)));
    }
    return vec3(e, hash(mod(i + near, n) + 5.0), sqrt(d));
  }`;

/** R: soft clouds, G: ridges, B: fine grain, A: cells */
const NOISE = /* glsl */ `
  void main() {
    float r = fbm(vUv, 5.0);
    float g = 0.0, a = 0.5, n = 6.0;
    for (int i = 0; i < 6; i++) { float v = 1.0 - abs(2.0 * pn(vUv * n, n) - 1.0); g += a * v * v; n *= 2.0; a *= 0.5; }
    gl_FragColor = vec4(smoothstep(0.2, 0.8, r), g, pn(vUv * 128.0, 128.0) * 0.6 + pn(vUv * 256.0, 256.0) * 0.4, clamp(cells(vUv * 22.0, 22.0, 0.95).x * 2.2, 0.0, 1.0));
  }`;
/** the sea: RG slope, B height, A lace of foam */
const WATER = /* glsl */ `
  float wave(vec2 u) {
    vec2 w = u + 0.035 * (vec2(fbm(u, 4.0), fbm(u + 0.37, 4.0)) - 0.5);
    float h = 0.0, sum = 0.0;
    for (int i = 0; i < 20; i++) {
      float k = float(i);
      vec2 v = vec2(floor(1.0 + k * 0.45 + 3.0 * hash(vec2(k, 1.0))), floor((hash(vec2(k, 2.0)) - 0.5) * (6.0 + k * 1.1)));
      float a = 1.0 / (1.0 + length(v));
      float s = sin(6.28318 * (dot(w, v) + hash(vec2(k, 3.0))));
      // peaked crests, wide troughs
      h += a * (1.0 - pow(abs(s), 0.75)); sum += a;
    }
    return h / sum + 0.10 * fbm(u, 16.0);
  }
  void main() {
    float e = 1.0 / 512.0, h = wave(vUv);
    vec2 s = vec2(wave(vUv + vec2(e, 0.0)) - h, wave(vUv + vec2(0.0, e)) - h) / e;
    vec2 w = vUv + 0.03 * (vec2(fbm(vUv, 8.0), fbm(vUv + 0.21, 8.0)) - 0.5);
    float lace = 1.0 - smoothstep(0.0, 0.16, cells(w * 14.0, 14.0, 1.0).x);
    lace = max(lace, 0.7 * (1.0 - smoothstep(0.0, 0.16, cells(w * 31.0, 31.0, 1.0).x)));
    gl_FragColor = vec4(clamp(s * 0.045 + 0.5, 0.0, 1.0), h, lace * smoothstep(0.25, 0.6, fbm(vUv + 0.5, 9.0)));
  }`;
/** plates of sea ice: R how far from the border, G the plate's own number, BA the slope of the snow on it */
const PLATES = /* glsl */ `
  float snow(vec2 u) { return fbm(u, 14.0) + 0.5 * fbm(u + 0.3, 40.0); }
  void main() {
    vec2 w = vUv + 0.012 * (vec2(fbm(vUv, 12.0), fbm(vUv + 0.61, 12.0)) - 0.5) + 0.004 * (vec2(fbm(vUv, 50.0), fbm(vUv + 0.4, 50.0)) - 0.5);
    vec3 c = cells(w * 9.0, 9.0, 1.0);
    // some plates have broken into smaller ones
    vec3 d = cells(w * 26.0, 26.0, 0.95);
    float broken = step(0.62, c.y);
    float edge = mix(c.x, min(c.x, d.x * 0.42 + 0.02), broken);
    float e = 1.0 / 512.0, h = snow(vUv);
    vec2 s = vec2(snow(vUv + vec2(e, 0.0)) - h, snow(vUv + vec2(0.0, e)) - h) / e;
    gl_FragColor = vec4(clamp(edge * 2.4, 0.0, 1.0), mix(c.y, d.y, broken), clamp(s * 0.03 + 0.5, 0.0, 1.0));
  }`;
/**
 * What steel and ice mirror, all round (x: azimuth, y: height): a dark night with a bright band over the horizon, two tall
 * soft lamps, one warm one. Not the scene itself: made so that bevels come out crisp, as in the figures of real machines.
 */
const ROOM = /* glsl */ `
  void main() {
    float a = vUv.x * 6.28318, y = vUv.y * 2.0 - 1.0;
    vec3 c = mix(vec3(0.05, 0.10, 0.22), vec3(0.012, 0.03, 0.09), smoothstep(0.0, 0.9, y));
    c = mix(vec3(0.02, 0.055, 0.12), c, smoothstep(-0.06, 0.02, y));
    // the band over the horizon, hard below and soft above
    c += vec3(0.62, 0.8, 1.0) * smoothstep(-0.02, 0.015, y) * exp(-max(0.0, y) * 5.5) * 0.85;
    c += vec3(0.05, 0.2, 0.34) * smoothstep(-0.03, -0.4, y) * smoothstep(-1.0, -0.5, y);
    // overhead: a long lamp with clear edges
    c += vec3(0.9, 0.97, 1.0) * smoothstep(0.52, 0.56, y) * smoothstep(0.86, 0.80, y) * (0.72 + 0.28 * sin(a * 2.0 + 0.6));
    // tall lamps left and right of the viewer
    float l = abs(mod(a - 0.9 + 3.14159, 6.28318) - 3.14159), r = abs(mod(a - 2.45 + 3.14159, 6.28318) - 3.14159);
    c += vec3(0.8, 0.92, 1.0) * smoothstep(0.2, 0.14, r) * smoothstep(-0.5, -0.3, y) * smoothstep(0.55, 0.4, y);
    c += vec3(1.0, 0.5, 0.16) * smoothstep(0.3, 0.12, l) * smoothstep(-0.65, -0.4, y) * smoothstep(0.3, 0.05, y) * 0.8;
    // mountains cut into the band
    float m = 0.10 + 0.10 * fbm(vec2(vUv.x, 0.3), 9.0);
    c *= mix(1.0, 0.32, smoothstep(m, m - 0.012, y) * step(0.0, y) * smoothstep(0.35, 0.65, pn(vec2(vUv.x * 6.0, 0.5), 6.0)));
    gl_FragColor = vec4(c, 1.0);
  }`;

const quad = new T.PlaneGeometry(2, 2);
const eye = new T.Camera();
export const FLAT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** one sheet that fills what it is drawn into */
export function sheet(fragmentShader: string, uniforms: Record<string, T.IUniform> = {}) {
  const scene = new T.Scene();
  const mesh = new T.Mesh(quad, new T.ShaderMaterial({ uniforms, vertexShader: FLAT, fragmentShader: `varying vec2 vUv; ${fragmentShader}`, depthTest: false, depthWrite: false }));
  mesh.frustumCulled = false;
  scene.add(mesh);
  return { scene, camera: eye, u: uniforms };
}
export type Sheet = ReturnType<typeof sheet>;

function target(w: number, h: number, wrap: T.Wrapping, colours: boolean) {
  const t = new T.WebGLRenderTarget(w, h, { depthBuffer: false, generateMipmaps: true, minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, wrapS: wrap, wrapT: wrap });
  t.texture.anisotropy = 8;
  if (colours) t.texture.colorSpace = T.SRGBColorSpace;
  return t;
}

export class Baked {
  private readonly jobs = [
    { t: target(512, 512, T.RepeatWrapping, false), s: sheet(TILE + NOISE) },
    { t: target(512, 512, T.RepeatWrapping, false), s: sheet(TILE + WATER) },
    { t: target(1024, 1024, T.RepeatWrapping, false), s: sheet(TILE + PLATES) },
    { t: target(512, 256, T.RepeatWrapping, true), s: sheet(TILE + ROOM) },
  ];
  readonly noise = this.jobs[0].t.texture;
  readonly water = this.jobs[1].t.texture;
  readonly plates = this.jobs[2].t.texture;
  readonly room = this.jobs[3].t.texture;
  private done = false;

  views = () => this.jobs.map(({ t, s }) => ({ what: s.scene, camera: s.camera, target: t }));

  draw(renderer: T.WebGLRenderer) {
    if (this.done) return;
    this.done = true;
    for (const { t, s } of this.jobs) {
      renderer.setRenderTarget(t);
      renderer.render(s.scene, s.camera);
    }
  }
}
