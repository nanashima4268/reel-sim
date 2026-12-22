import { cavern } from './cavern.ts';
import { gallery } from './gallery.ts';
import * as THREE from 'three';

export type Rgb = [number, number, number];
/** '#rrggbb' → sRGB 0..1 */
export const rgb = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as Rgb;

export interface BgParams {
  room: number;
  impact: number;
  /** forward speed in frames per second */
  speed: number;
  /** 0..1: how strongly the veins glow */
  veinGlow: number;
  /** 0..1: how far the rock face has cracked open */
  crack: number;
  /** 0..1: darkness over everything (quake, end screen) */
  dark: number;
  /** 0..1: red flash */
  flash: number;
  /** screen shake in px */
  shake: number;
  /** colour of the stone of the AT's cave, and 1 = the last games of a set */
  gem: Rgb;
  /** the normal stage further in (坑道) instead of at the mouth (坑口) */
  inner: boolean;
  /** which game of the 掘削3連 the rock face is seen in, 0 = the CZ */
  cut: number;
  tense: number;
}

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
    this.tunnel = gallery(w / h, h);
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
