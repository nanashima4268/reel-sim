import { cavern } from './cavern.ts';
import { gallery } from './gallery.ts';
import * as THREE from 'three';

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
  /** colour of the stone of the AT's cave, and 1 = the last games of a set */
  gem: Rgb;
  tense: number;
}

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
  for (const [ch, seed] of [
    [0, 11],
    [1, 29],
  ] as const) {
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

// Only a procedural roughness field is shared. All visible surfaces have depth.
let grain: THREE.DataTexture | undefined;
/** the AT's room is the cave; the others are galleries */
const CAVE = 3;
export class Background {
  private cave: ReturnType<typeof cavern>;
  private tunnel: ReturnType<typeof gallery>;
  readonly mesh: THREE.Group;
  private z = 0;
  private last = -1;
  private shake = new THREE.Vector2();
  constructor(w: number, h: number) {
    this.tunnel = gallery((grain ??= noiseTexture()), w / h);
    this.cave = cavern(w / h, h);
    this.mesh = new THREE.Group();
    this.mesh.add(this.tunnel.mesh, this.cave.mesh);
  }
  prepare(draw: () => void) {
    this.cave.mesh.visible = false;
    this.tunnel.mesh.visible = true;
    this.tunnel.prepare(draw);
    this.cave.mesh.visible = true;
    draw();
  }
  update(t: number, p: BgParams, h: number) {
    const dt = this.last < 0 ? 0 : Math.min(0.1, (t - this.last) / 1000);
    this.last = t;
    this.z += dt * p.speed;
    this.shake.set((p.shake * Math.sin(t / 21)) / h, (p.shake * Math.cos(t / 17)) / h);
    const cave = p.room === CAVE;
    this.cave.mesh.visible = cave;
    this.tunnel.mesh.visible = !cave;
    (cave ? this.cave : this.tunnel).update(t, this.z, p, this.shake);
  }
}
