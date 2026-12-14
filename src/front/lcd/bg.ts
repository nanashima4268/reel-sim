/**
 * Full-screen background of the machine #2 LCD: a mine shaft seen from a moving cart, drawn in
 * one fragment shader (rock walls, timber frames, rails, glowing ore veins, light at the far end).
 * The same shader also draws the CZ rock face and the dark end-screen backdrop.
 */
import * as THREE from 'three';

export type Rgb = [number, number, number];
/** '#rrggbb' → sRGB 0..1 */
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;
export const mixRgb = (a: Rgb, b: Rgb, k: number): Rgb => a.map((x, i) => x + (b[i] - x) * k) as Rgb;

export interface BgParams {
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

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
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
  // a squared-off shaft: blend between round and box distance
  float box = max(abs(p.x) * 0.82, abs(p.y) * 1.1);
  float rr = mix(length(p * vec2(0.9, 1.1)), box, 0.75);
  float a = atan(p.y, p.x);
  float z = 0.32 / (rr + 0.015) + uZ;
  vec2 wallUv = vec2(a * 2.6, z * 1.4);
  float n = fbm(wallUv);
  vec3 col = mix(uWall * 0.35, uWall * 1.15, n);
  // ore veins
  float v = smoothstep(0.6, 0.68, fbm(vec2(a * 4.0 + 3.1, z * 1.9)));
  col += uVein * v * uVeinGlow * (0.75 + 0.25 * sin(uTime * 3.0 + z * 2.0));
  // timber frames every 2 units of depth; posts and cap beams
  float f = fract(z * 0.5);
  float frame = smoothstep(0.0, 0.03, f) * smoothstep(0.2, 0.12, f);
  vec3 wood = vec3(0.30, 0.17, 0.08) * (0.55 + 0.6 * fbm(wallUv * 3.0));
  col = mix(col, wood, frame * 0.92);
  // lamps hung on every other frame, upper corners
  float fl = fract(z * 0.25);
  float lampRing = smoothstep(0.1, 0.0, abs(fl - 0.06)) * smoothstep(0.35, 0.18, abs(abs(a) - 1.05));
  col += vec3(1.0, 0.72, 0.38) * lampRing * 0.9 * step(0.0, p.y);
  // floor: rails and sleepers below the vanishing point
  if (p.y < 0.0) {
    float h = -p.y;
    float rail = min(abs(p.x - 0.42 * h), abs(p.x + 0.42 * h));
    float railW = 0.012 * h + 0.0015;
    float zf = 0.06 / (h + 0.004) + uZ * 1.2;
    float sleeper = smoothstep(0.0, 0.05, fract(zf)) * smoothstep(0.3, 0.22, fract(zf)) * step(abs(p.x), 0.6 * h);
    col = mix(col, vec3(0.20, 0.12, 0.07) * (0.6 + 0.5 * n), sleeper * 0.85);
    col = mix(col, vec3(0.75, 0.70, 0.66), smoothstep(railW, railW * 0.4, rail) * 0.9);
  }
  // depth fog: dark in the middle distance, light at the far end
  col *= smoothstep(0.02, 0.32, rr) * 0.85 + 0.15;
  col += uCore * (exp(-rr * 10.0) * 1.6 + exp(-rr * 3.5) * 0.25);
  // rock face (CZ): a wall closing the shaft, with cracks that grow
  if (uFace > 0.0) {
    float fr = length(p * vec2(0.85, 1.0));
    float inside = smoothstep(0.48, 0.44, fr) * uFace;
    float rock = fbm(p * 6.0);
    vec3 face = mix(uWall * 0.5, uWall * 1.3, rock);
    float e = cells(p * 5.5 + 3.0);
    float reach = smoothstep(uCrack * 0.5 + 0.02, uCrack * 0.5 - 0.06, fr);
    float crack = smoothstep(0.06, 0.0, e) * reach;
    face += uVein * crack * (1.5 + 0.5 * sin(uTime * 6.0));
    face += uCore * exp(-fr * 7.0) * uCrack * 0.8;
    col = mix(col, face, inside);
  }
  // vignette, darkness, flash
  vec2 q = vUv - 0.5;
  col *= 1.0 - dot(q, q) * 1.1;
  col *= 1.0 - uDark;
  col = mix(col, vec3(1.0, 0.12, 0.16), uFlash * 0.75);
  gl_FragColor = vec4(toLinear(col), 1.0);
}
`;

export class Background {
  readonly mesh: THREE.Mesh;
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
  }

  update(t: number, p: BgParams, h: number) {
    const dt = this.last < 0 ? 0 : Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.z += dt * p.speed;
    const u = this.mat.uniforms;
    u.uTime.value = t / 1000;
    u.uZ.value = this.z;
    u.uVeinGlow.value = p.veinGlow;
    u.uFace.value = p.face;
    u.uCrack.value = p.crack;
    u.uDark.value = p.dark;
    u.uFlash.value = p.flash;
    (u.uShake.value as THREE.Vector2).set(p.shake * Math.sin(t / 21) / h, p.shake * Math.cos(t / 17) / h);
    (u.uWall.value as THREE.Vector3).set(...p.wall);
    (u.uVein.value as THREE.Vector3).set(...p.vein);
    (u.uCore.value as THREE.Vector3).set(...p.core);
  }
}
