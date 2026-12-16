import * as THREE from 'three';

type Name = 'art' | 'bonus';
/** LEDs behind a printed window: full in about three frames, out a little slower */
const ON_MS = 50;
const OFF_MS = 160;
/** print seen by the hall's light alone, and with its LEDs on */
const DARK = 0.17;

/**
 * The windows beside machine #3's reels. They only repeat what the screen has already announced:
 * the caller switches them on after the announcement, never on an internal win.
 */
export class Notices {
  private readonly parts = new Map<Name, { mat: THREE.MeshBasicMaterial; halo: THREE.MeshBasicMaterial; on: boolean; level: number }>();
  private last = 0;

  constructor(scene: THREE.Scene, at: Record<Name, [number, number, number, number]>, art: (name: Name) => HTMLCanvasElement) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const fall = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    for (const [stop, a] of [[0, 0.9], [0.45, 0.4], [1, 0]]) fall.addColorStop(stop, `rgba(255,150,60,${a})`);
    g.fillStyle = fall;
    g.fillRect(0, 0, 64, 64);
    const glow = new THREE.CanvasTexture(c);
    glow.colorSpace = THREE.SRGBColorSpace;
    for (const name of Object.keys(at) as Name[]) {
      const [x, y, w, h] = at[name];
      const map = new THREE.CanvasTexture(art(name));
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, toneMapped: false });
      mat.color.setScalar(DARK);
      const window = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
      window.name = 'NOTICE.' + name;
      window.position.set(x, y, 3.4);
      const halo = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
      const bloom = new THREE.Mesh(new THREE.PlaneGeometry(w * 1.7, h * 1.5), halo);
      bloom.name = 'NOTICE.halo.' + name;
      bloom.position.set(x, y, 4);
      scene.add(window, bloom);
      this.parts.set(name, { mat, halo, on: false, level: 0 });
    }
  }

  set(name: Name, on: boolean) {
    this.parts.get(name)!.on = on;
  }

  tick(now: number) {
    const dt = Math.min(100, now - this.last);
    this.last = now;
    for (const p of this.parts.values()) {
      p.level = Math.min(1, Math.max(0, p.level + (p.on ? dt / ON_MS : -dt / OFF_MS)));
      p.mat.color.setScalar(DARK + (1 - DARK) * p.level);
      p.halo.opacity = 0.5 * p.level;
    }
  }
}
