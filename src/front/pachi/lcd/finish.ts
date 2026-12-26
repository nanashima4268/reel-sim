import * as T from 'three';
import { sheet } from './bake.ts';

/** what is brighter than the rest spreads: read by four, the brighter share only */
const BRIGHT = /* glsl */ `
  uniform sampler2D map; uniform vec2 px;
  vec3 r(vec2 d) { vec3 c = texture2D(map, vUv + d * px).rgb; float m = max(c.r, max(c.g, c.b)); return c * smoothstep(0.74, 1.10, m); }
  void main() { gl_FragColor = vec4(0.25 * (r(vec2(-1.0)) + r(vec2(1.0, -1.0)) + r(vec2(-1.0, 1.0)) + r(vec2(1.0))), 1.0); }`;
const DOWN = /* glsl */ `
  uniform sampler2D map; uniform vec2 px;
  void main() { vec2 a = px * vec2(1.0, -1.0); gl_FragColor = vec4((texture2D(map, vUv).rgb * 4.0 + texture2D(map, vUv + px).rgb + texture2D(map, vUv - px).rgb + texture2D(map, vUv + a).rgb + texture2D(map, vUv - a).rgb) / 8.0, 1.0); }`;
/** a wider one laid over a finer one, softly */
const UP = /* glsl */ `
  uniform sampler2D map, fine; uniform vec2 px;
  void main() {
    vec3 s = vec3(0.0);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) s += texture2D(map, vUv + vec2(float(x), float(y)) * px).rgb * (x == 0 ? 2.0 : 1.0) * (y == 0 ? 2.0 : 1.0);
    gl_FragColor = vec4(s / 16.0 * 0.72 + texture2D(fine, vUv).rgb * 0.55, 1.0);
  }`;
/** the lens draws lamps out sideways */
const STREAK = /* glsl */ `
  uniform sampler2D map; uniform vec2 px;
  void main() {
    vec3 s = vec3(0.0); float w = 0.0;
    for (int i = -9; i <= 9; i++) { float k = float(i), a = exp(-abs(k) * 0.22); vec3 c = texture2D(map, vUv + vec2(k * abs(k) * 0.24 + k, 0.0) * px).rgb; s += c * smoothstep(0.35, 1.1, max(c.r, max(c.g, c.b))) * a; w += a; }
    gl_FragColor = vec4(s / w, 1.0);
  }`;
/**
 * The one pass that copies the picture: edges smoothed along their direction (after Timothy Lottes' FXAA, as
 * ../../lcd/edges.ts), the glow added, corners a little darker, and a grain finer than one step of 8 bits against banding.
 */
const FINISH = /* glsl */ `
  uniform sampler2D map, soft, streak; uniform vec3 hue; uniform float time;
  float seen(vec3 c) { return sqrt(dot(c, vec3(.2126, .7152, .0722))); }
  void main() {
    vec2 px = 1.0 / vec2(textureSize(map, 0));
    vec3 mid = texture2D(map, vUv).rgb;
    float m = seen(mid);
    float nw = seen(texture2D(map, vUv + px * vec2(-.5, .5)).rgb), ne = seen(texture2D(map, vUv + px * .5).rgb);
    float sw = seen(texture2D(map, vUv - px * .5).rgb), se = seen(texture2D(map, vUv + px * vec2(.5, -.5)).rgb);
    float lo = min(m, min(min(nw, ne), min(sw, se))), hi = max(m, max(max(nw, ne), max(sw, se)));
    vec3 c = mid;
    if (hi - lo > max(.035, hi * .1)) {
      vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
      float least = 1. / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * .03, .008));
      dir = clamp(dir * least, -6., 6.) * px;
      vec3 a = .5 * (texture2D(map, vUv - dir / 6.).rgb + texture2D(map, vUv + dir / 6.).rgb);
      vec3 b = .5 * a + .25 * (texture2D(map, vUv - dir * .5).rgb + texture2D(map, vUv + dir * .5).rgb);
      float s = seen(b);
      c = s < lo || s > hi ? a : b;
    }
    vec3 g = texture2D(soft, vUv).rgb;
    c += g * (1.0 - 0.45 * c) * 0.42 + texture2D(streak, vUv).rgb * mix(vec3(1.0), hue * 1.6, 0.5) * 0.9;
    vec2 q = vUv - 0.5;
    c *= 1.0 - 0.55 * smoothstep(0.30, 0.95, dot(q, q) * 2.0);
    // a little more contrast and colour, as the makers' own pictures have
    float l = dot(c, vec3(.2126, .7152, .0722));
    c = max(vec3(0.0), mix(vec3(l), c, 1.24));
    c *= mix(1.0, smoothstep(-0.10, 0.55, l) * 1.10, 0.45) * 1.32;
    c = c / (1.0 + max(0.0, max(c.r, max(c.g, c.b)) - 0.82) * 0.55);
    c += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 420.0 * (0.4 + sqrt(l));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }`;

export class Finish {
  private readonly rt = [4, 8, 16, 8, 4, 8].map((by) => ({ by, t: new T.WebGLRenderTarget(4, 4, { depthBuffer: false }) }));
  private readonly steps;
  private readonly last;

  constructor(source: T.Texture, hue: { value: T.Color }) {
    const [a, b, c, up1, up2, streak] = this.rt.map((r) => r.t);
    for (const { t } of this.rt) t.texture.colorSpace = T.SRGBColorSpace;
    const u = (map: T.Texture, fine?: T.Texture) => ({ map: { value: map }, px: { value: new T.Vector2() }, ...(fine && { fine: { value: fine } }) });
    this.steps = [
      { t: a, s: sheet(BRIGHT, u(source)) },
      { t: b, s: sheet(DOWN, u(a.texture)) },
      { t: c, s: sheet(DOWN, u(b.texture)) },
      { t: up1, s: sheet(UP, u(c.texture, b.texture)) },
      { t: up2, s: sheet(UP, u(up1.texture, a.texture)) },
      { t: streak, s: sheet(STREAK, u(b.texture)) },
    ];
    this.last = sheet(FINISH, { map: { value: source }, soft: { value: up2.texture }, streak: { value: streak.texture }, hue, time: { value: 0 } });
  }
  size(w: number, h: number) {
    for (const { by, t } of this.rt) t.setSize(Math.ceil(w / by), Math.ceil(h / by));
  }
  views = (target: T.WebGLRenderTarget) => [...this.steps.map(({ t, s }) => ({ what: s.scene, camera: s.camera, target: t })), { what: this.last.scene, camera: this.last.camera, target }];
  draw(renderer: T.WebGLRenderer, target: T.WebGLRenderTarget) {
    for (const { t, s } of this.steps) {
      const from = s.u.map.value as T.Texture<{ width: number; height: number }>;
      s.u.px.value.set(1 / from.image.width, 1 / from.image.height);
      renderer.setRenderTarget(t);
      renderer.render(s.scene, s.camera);
    }
    renderer.setRenderTarget(target);
    renderer.render(this.last.scene, this.last.camera);
  }
}
