import * as THREE from 'three';
import type { FoxStage, MaskStep } from '../engine/show-m3.ts';
import type { Cabinet } from './cabinet.ts';

export type FoxScene = 'road' | 'lost' | 'festival' | 'glow';

const FILES: Partial<Record<FoxScene, string>> = { road: 'street', lost: 'forest', festival: 'stage' };
/** how long the mask stays closed after an announcement */
const HOLD_MS = 1500;
/** where the boards stop before a result (docs/specs/presentation-m3.md): one side, or both with a narrow gap */
const STEP_AT: Record<MaskStep, [number, number]> = { none: [0, 0], half: [1, 0], gap: [0.86, 0.86] };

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
 * Machine #3's LCD until its animated screen is made (docs/plans/m3-production.md, stage 4): still pictures per stage, and the
 * mask boards moved as the presentation lottery decided. It is told only what the player is being told.
 */
export class FoxLcd {
  private readonly pictures: Record<FoxScene, THREE.Texture>;
  private readonly cab: Cabinet;
  private shown: FoxScene | null = null;
  private closedAt = -1e9;
  private reopen = false;
  /** a result in progress: the boards wait at `step` until `at`, then close (win) or go back */
  private pending: { at: number; win: boolean } | null = null;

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

  /** a win told now: the boards close at once */
  announce(now: number) {
    this.pending = null;
    this.closedAt = now;
    this.reopen = true;
    this.cab.mask!.move(1, 1, now);
  }

  /** a result after a pause: the boards go to `step`, and when `hold` ms have passed close (a win) or go back */
  result(now: number, step: MaskStep, hold: number, win: boolean) {
    this.cab.mask!.move(...STEP_AT[step], now);
    this.pending = { at: now + hold, win };
  }

  tick(now: number, stage: FoxStage) {
    const p = this.pending;
    if (p && now >= p.at) {
      this.pending = null;
      if (p.win) this.announce(now);
      else this.cab.mask!.move(0, 0, now);
    }
    const held = now - this.closedAt;
    if (this.reopen && held >= HOLD_MS) {
      this.reopen = false;
      this.cab.mask!.move(0, 0, now);
    }
    const scene: FoxScene =
      held < HOLD_MS ? 'glow' : stage.kind === 'art' || stage.kind === 'bonus' ? 'festival' : stage.kind === 'normal' && stage.scene === 0 ? 'road' : 'lost';
    this.show(scene);
    this.cab.mask!.tick(now);
  }
}
