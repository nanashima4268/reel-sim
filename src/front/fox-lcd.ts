import * as THREE from 'three';
import type { Cabinet } from './cabinet.ts';

export type FoxScene = 'road' | 'lost' | 'festival' | 'glow';

const FILES: Partial<Record<FoxScene, string>> = { road: 'street', lost: 'forest', festival: 'stage' };
/** how long the mask stays closed after an announcement */
const HOLD_MS = 1500;

/** the light behind the closed mask */
function glow(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 210;
  c.height = 155;
  const g = c.getContext('2d')!;
  const light = g.createRadialGradient(105, 78, 8, 105, 78, 120);
  ['#fff6d8', '#ffd060', '#ff7a2a'].forEach((color, i) => light.addColorStop(i / 2, color));
  g.fillStyle = light;
  g.fillRect(0, 0, 210, 155);
  return new THREE.CanvasTexture(c);
}

/**
 * Machine #3's LCD until its presentation is made (docs/plans/m3-production.md, stage 4): still pictures, uploaded once, and the mask closing when ART is announced.
 * It is told only what the player has already been told.
 */
export class FoxLcd {
  private readonly pictures: Record<FoxScene, THREE.Texture>;
  private readonly cab: Cabinet;
  private shown: FoxScene | null = null;
  private closedAt = -1e9;

  constructor(cab: Cabinet) {
    this.cab = cab;
    const load = (scene: FoxScene) => new THREE.TextureLoader().load(`/lcd/fox-${FILES[scene]}.webp`, (t) => cab.renderer.initTexture(t));
    this.pictures = { road: load('road'), lost: load('lost'), festival: load('festival'), glow: glow() };
    cab.renderer.initTexture(this.pictures.glow);
    for (const t of Object.values(this.pictures)) t.colorSpace = THREE.SRGBColorSpace;
    this.show('road');
  }

  private show(scene: FoxScene) {
    if (scene === this.shown) return;
    this.shown = scene;
    this.cab.lcd!.setTexture(this.pictures[scene]);
    this.cab.mask!.light(this.pictures[scene]);
  }

  announce(now: number) {
    this.closedAt = now;
    this.cab.mask!.move(1, 1, now);
  }

  tick(now: number, state: 'normal' | 'prep' | 'art') {
    const held = now - this.closedAt;
    if (held >= HOLD_MS) this.cab.mask!.move(0, 0, now);
    this.show(held < HOLD_MS ? 'glow' : state === 'art' ? 'festival' : state === 'prep' ? 'lost' : 'road');
    this.cab.mask!.tick(now);
  }
}
