import * as THREE from 'three';
import type { Cabinet } from './cabinet.ts';

export type FoxScene = 'road' | 'lost' | 'festival' | 'glow';

const W = 840;
const H = 620;
const SKY: Record<FoxScene, string[]> = {
  road: ['#140a30', '#4a2168', '#b8452f'],
  lost: ['#0a1022', '#1c3550', '#4d6f78'],
  festival: ['#2a0f4a', '#a22f5a', '#ff8a3a'],
  glow: ['#ffe9b0', '#ffd060', '#ff9a30'],
};

/** Placeholder pictures until the real LCD is made (docs/plans/m3-production.md, stage 4). */
function draw(scene: FoxScene): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const sky = g.createLinearGradient(0, 0, 0, H);
  SKY[scene].forEach((color, i) => sky.addColorStop(i / 2, color));
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  if (scene !== 'glow') {
    g.fillStyle = '#ffeccb';
    g.beginPath();
    g.arc(650, 130, 52, 0, 7);
    g.fill();
    g.fillStyle = '#12081f';
    g.beginPath();
    g.moveTo(0, 430);
    for (const [x, y] of [[120, 340], [240, 400], [400, 300], [560, 400], [700, 330], [W, 400], [W, H], [0, H]]) g.lineTo(x, y);
    g.fill();
    g.fillStyle = scene === 'lost' ? '#6a7c80' : '#b98a58';
    g.beginPath();
    g.moveTo(395, 400);
    g.lineTo(445, 400);
    g.lineTo(590, H);
    g.lineTo(250, H);
    g.fill();
    g.strokeStyle = '#d63a22';
    g.lineCap = 'square';
    for (const [w, pts] of [[24, [270, H, 290, 250]], [24, [570, H, 550, 250]], [26, [210, 232, 630, 232]], [16, [262, 300, 578, 300]]] as [number, number[]][]) {
      g.lineWidth = w;
      g.beginPath();
      g.moveTo(pts[0], pts[1]);
      g.lineTo(pts[2], pts[3]);
      g.stroke();
    }
    for (let i = 0; i < 5; i++) {
      for (const s of [-1, 1]) {
        const x = 420 + s * (210 + i * 48);
        const y = 400 + i * 40;
        const r = 14 + i * 6;
        const glow = g.createRadialGradient(x, y, 0, x, y, r * 3);
        glow.addColorStop(0, scene === 'lost' ? '#9fe8ffcc' : '#ffb35acc');
        glow.addColorStop(1, '#0000');
        g.fillStyle = glow;
        g.fillRect(x - r * 3, y - r * 3, r * 6, r * 6);
        g.fillStyle = scene === 'lost' ? '#d8fbff' : '#ff8a3c';
        g.beginPath();
        g.ellipse(x, y, r * 0.8, r, 0, 0, 7);
        g.fill();
      }
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** how long the closed mask holds before it opens on the next picture */
const HOLD_MS = 1500;

/**
 * Machine #3's placeholder LCD: still pictures, uploaded once, and the mask closing when ART is announced.
 * It is told only what the player has already been told.
 */
export class FoxLcd {
  private readonly pictures: Record<FoxScene, THREE.CanvasTexture>;
  private readonly cab: Cabinet;
  private shown: FoxScene | null = null;
  private closedAt = -1e9;

  constructor(cab: Cabinet) {
    this.cab = cab;
    this.pictures = { road: draw('road'), lost: draw('lost'), festival: draw('festival'), glow: draw('glow') };
    for (const t of Object.values(this.pictures)) cab.renderer.initTexture(t);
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
