import { gallery } from './gallery.ts';
import * as THREE from 'three';

// Shared by the cabinet and the fixed-state renderer. Keep the procedural mine as an offline fallback.
let atlas: THREE.Texture | null = null;
export async function loadDepths() {
  try {
    atlas = await new THREE.TextureLoader().loadAsync('./lcd/depths.webp');
    atlas.minFilter = THREE.LinearFilter;
    atlas.generateMipmaps = false;
  } catch { /* procedural fallback */ }
}

export type Rgb = [number, number, number];
/** '#rrggbb' → sRGB 0..1 */
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
export const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => a.map((x, i) => x + (b[i] - x) * k) as Rgb;

export interface BgParams {
  room: number;
  impact: number;
  /** forward speed in frames per second */
  speed: number;
  /** wall, vein and far-light colours (sRGB 0..1) */
  wall: Rgb;
  vein: Rgb;
  core: Rgb;
  /** 0..1: how strongly the veins glow */
  veinGlow: number;
  /** 0..1: rock face closing the shaft (CZ) and its cracks */
  face: number;
  crack: number;
  /** 0..1: darkness over everything (quake, end screen) */
  dark: number;
  /** 0..1: red flash */
  flash: number;
  /** screen shake in px */
  shake: number;
}

const vert = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vUv;
uniform float uTime, uZ, uVeinGlow, uFace, uCrack, uDark, uFlash, uAspect;
uniform vec2 uShake;
uniform vec3 uWall, uVein, uCore;

uniform sampler2D uAtlas;
uniform float uRoom, uImpact;
uniform sampler2D uNoise;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
// tileable fbm baked into a texture (period 8 units); channels hold independent fields
float fbm(vec2 p) { return texture2D(uNoise, p / 8.0).r; }
float fbmB(vec2 p) { return texture2D(uNoise, p / 8.0).g; }
// cell edges for cracks
float cells(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 8.0, d2 = 8.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 g = vec2(float(x), float(y));
    vec2 o = vec2(hash(i + g), hash(i + g + 17.0));
    float d = length(g + o - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
vec3 toLinear(vec3 c) { return pow(max(c, 0.0), vec3(2.2)); }

void main() {
  vec2 p = (vUv - vec2(0.5, 0.56)) * vec2(uAspect, 1.0) + uShake;
  vec3 col;
  if (uRoom >= 0.) {
    vec2 offset = vec2(mod(uRoom,2.), 1. - floor(uRoom/2.));
    vec2 uv = clamp(vUv + uShake, .012, .988);
    col = texture2D(uAtlas, .5 * (offset + uv)).rgb;
    float r = length(p);
    float a = atan(p.y,p.x);
    // Shafts of light, a drifting dust field and glints on bright facets.
    float shafts = fbm(vec2(4.*a + .18*uTime, .06*uZ));
    float mist = fbmB(uv*3. + vec2(-.06,.04)*uTime);
    float glint = pow(max(0., sin(11.*mist + 3.*uTime + uv.x*9.)), 12.);
    col += uCore * (max(0., shafts-.4)*.32 + glint*pow(max(col.r,col.b),5.)*.32);
    col *= mix(vec3(.78),vec3(1.08),mist) + .16*uWall;
    vec2 dust = vec2(uv.x*28.+.22*sin(uTime+uv.y*4.), uv.y*15.-uTime*.58);
    vec2 id = floor(dust);
    float seed = hash(id);
    vec2 d = fract(dust)-.2-.6*vec2(seed,hash(id+17.));
    col += uCore * (.5+.5*sin(seed*71.+uTime*2.)) * exp(-dot(d,d)*320.);
    if (uFace > .01) {
      float edge = cells(p * 5.5 + 3.);
      float reach = 1.-smoothstep(.44*uCrack,.44*uCrack+.08,r);
      col += (uVein+uCore*.55)*reach*exp(-edge*67.)*uFace;
    }
    float shock = 1.-smoothstep(.0,.065,abs(r-(1.-uImpact)*.85));
    col += uCore*uImpact*(shock*.85 + pow(shafts,4.)*1.4);
    col += uVein * uVeinGlow * .32 * smoothstep(.43,.83,r);
  } else {
  // a squared-off shaft: blend between round and box distance
  float box = max(abs(p.x) * 0.82, abs(p.y) * 1.1);
  float rr = mix(length(p * vec2(0.9, 1.1)), box, 0.75);
  float a = atan(p.y, p.x);
  float au = (a / 6.2831853 + 0.5) * 8.0;
  float z = 1.1 / (rr + 0.015) + uZ;
  vec2 wallUv = vec2(au * 2.0, z * 0.45);
  float n = fbm(wallUv);
  float n2 = fbmB(wallUv * 4.0);
  // rough rock: large shapes plus fine grain, lit from the cart's lamp (near walls brighter)
  col = mix(uWall * 0.6, uWall * 1.8, n) * (0.75 + 0.5 * n2);
  // the cart's own headlamp lights the nearest walls
  col *= 0.75 + 0.9 * smoothstep(0.25, 0.8, rr);
  // ore veins
  float v = smoothstep(0.68, 0.74, fbmB(vec2(au * 3.0, z * 0.6)));
  col += uVein * v * uVeinGlow * (0.75 + 0.25 * sin(uTime * 3.0 + z * 2.0));
  // lamps hung on every other frame: warm pools of light on the walls behind them
  float fl = fract(z * 0.25);
  col += vec3(1.0, 0.62, 0.28) * exp(-fl * 5.0) * 0.7 * (0.7 + 0.3 * n);
  // timber frames every 2 units of depth: a beam with a lit front edge
  float f = fract(z * 0.5);
  float frame = smoothstep(0.0, 0.02, f) * smoothstep(0.17, 0.11, f);
  vec3 wood = vec3(0.46, 0.28, 0.13) * (0.55 + 0.7 * fbm(vec2(au * 6.0, z * 2.0)));
  wood += vec3(0.35, 0.22, 0.10) * smoothstep(0.05, 0.0, abs(f - 0.03));
  col = mix(col, wood, frame);
  // the lamp itself, upper corners of the frame
  float lampRing = smoothstep(0.05, 0.0, abs(fl - 0.04)) * smoothstep(0.3, 0.12, abs(abs(a) - 0.95));
  col += vec3(1.0, 0.8, 0.5) * lampRing * 1.4 * step(0.0, p.y);
  // floor: rails and sleepers below the vanishing point
  if (p.y < 0.0) {
    float h = -p.y;
    float rail = min(abs(p.x - 0.42 * h), abs(p.x + 0.42 * h));
    float railW = 0.012 * h + 0.0015;
    float zf = 0.06 / (h + 0.004) + uZ * 1.2;
    float sleeper = smoothstep(0.0, 0.05, fract(zf)) * smoothstep(0.3, 0.22, fract(zf)) * step(abs(p.x), 0.6 * h);
    col = mix(col, vec3(0.30, 0.18, 0.10) * (0.6 + 0.5 * n), sleeper * 0.9);
    col = mix(col, vec3(0.85, 0.80, 0.74), smoothstep(railW, railW * 0.4, rail) * 0.95);
  }
  // depth: walls fade into the dark middle distance, light at the far end
  col *= smoothstep(0.01, 0.2, rr) * 0.9 + 0.1;
  col += uCore * (exp(-rr * 12.0) * 1.3 + exp(-rr * 3.5) * 0.18);
  // rock face (CZ): a wall closing the shaft, with cracks that grow
  if (uFace > 0.0) {
    float fr = length(p * vec2(0.85, 1.0));
    float inside = smoothstep(0.5, 0.46, fr) * uFace;
    float rock = fbm(p * 6.0);
    float grain = fbm(p * 22.0);
    // a lit rock face: lighter in the middle where the lamp hits it, with a dark rim
    vec3 face = mix(uWall * 0.7, uWall * 1.9, rock) * (0.85 + 0.3 * grain);
    face *= 1.15 - fr * 1.2;
    float e = cells(p * 5.5 + 3.0);
    float reach = smoothstep(uCrack * 0.5 + 0.02, uCrack * 0.5 - 0.06, fr);
    float crack = smoothstep(0.05, 0.0, e) * reach;
    face *= 1.0 - smoothstep(0.08, 0.0, e) * reach * 0.6;
    face += uVein * crack * (1.6 + 0.5 * sin(uTime * 6.0));
    face += uCore * exp(-fr * 7.0) * uCrack * 0.6;
    float rim = smoothstep(0.42, 0.5, fr) * smoothstep(0.54, 0.5, fr);
    col = mix(col, face, inside);
    col *= 1.0 - rim * uFace * 0.5;
  }
  }
  // vignette, darkness, flash
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 1.1;
  col *= 1.0 - uDark;
  col = mix(col, vec3(1.0, 0.12, 0.16), uFlash * 0.75);
  gl_FragColor = vec4(toLinear(col), 1.0);
}
`;

/** a 256² tileable value-noise fbm (r and g: two independent fields), made once */
function noiseTexture(): THREE.DataTexture {
  const N = 256;
  const data = new Uint8Array(N * N * 4);
  const grid = (cells: number, seed: number) => {
    const v = new Float32Array(cells * cells);
    let s = seed >>> 0;
    for (let i = 0; i < v.length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      v[i] = s / 4294967296;
    }
    return (x: number, y: number) => {
      const fx = (x / N) * cells;
      const fy = (y / N) * cells;
      const ix = Math.floor(fx);
      const iy = Math.floor(fy);
      const ux = fx - ix;
      const uy = fy - iy;
      const sx = ux * ux * (3 - 2 * ux);
      const sy = uy * uy * (3 - 2 * uy);
      const at = (i: number, j: number) => v[((j % cells) * cells + (i % cells)) | 0];
      return (at(ix, iy) * (1 - sx) + at(ix + 1, iy) * sx) * (1 - sy) + (at(ix, iy + 1) * (1 - sx) + at(ix + 1, iy + 1) * sx) * sy;
    };
  };
  for (const [ch, seed] of [[0, 11], [1, 29]] as const) {
    const oct = [8, 16, 32, 64].map((c, k) => grid(c, seed + k * 101));
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        let f = 0;
        let a = 0.5;
        for (const o of oct) {
          f += a * o(x, y);
          a *= 0.5;
        }
        data[(y * N + x) * 4 + ch] = Math.round(Math.min(1, f / 0.9375) * 255);
      }
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export class Background {
  readonly mesh: THREE.Mesh;
  private tunnel: ReturnType<typeof gallery>;
  private mat: THREE.ShaderMaterial;
  private z = 0;
  private last = -1;

  constructor(w: number, h: number) {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: vert,
      fragmentShader: frag,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        uAtlas: { value: atlas },
        uRoom: { value: -1 },
        uImpact: { value: 0 },
        uNoise: { value: noiseTexture() },
        uTime: { value: 0 },
        uZ: { value: 0 },
        uVeinGlow: { value: 0.4 },
        uFace: { value: 0 },
        uCrack: { value: 0 },
        uDark: { value: 0 },
        uFlash: { value: 0 },
        uAspect: { value: w / h },
        uShake: { value: new THREE.Vector2() },
        uWall: { value: new THREE.Vector3() },
        uVein: { value: new THREE.Vector3() },
        uCore: { value: new THREE.Vector3() },
      },
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.mat);
    this.mesh.position.set(w / 2, -h / 2, -10);
    this.mesh.renderOrder = -100;
    this.tunnel = gallery(this.mat.uniforms.uNoise.value, w/h, atlas);
    this.mesh.add(this.tunnel.mesh);
  }

  update(t: number, p: BgParams, h: number) {
    const dt = this.last < 0 ? 0 : Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.z += dt * p.speed;
    const u = this.mat.uniforms;
    u.uRoom.value = atlas ? p.room : -1;
    u.uImpact.value = p.impact;
    u.uTime.value = t / 1000;
    u.uZ.value = this.z;
    u.uVeinGlow.value = p.veinGlow;
    u.uFace.value = p.face;
    u.uCrack.value = p.crack;
    u.uDark.value = p.dark;
    u.uFlash.value = p.flash;
    (u.uShake.value as THREE.Vector2).set(p.shake * Math.sin(t / 21) / h, p.shake * Math.cos(t / 17) / h);
    this.tunnel.update(t,this.z,p,u.uShake.value);
    (u.uWall.value as THREE.Vector3).set(...p.wall);
    (u.uVein.value as THREE.Vector3).set(...p.vein);
    (u.uCore.value as THREE.Vector3).set(...p.core);
  }
}
