import * as T from 'three';
import { envelope } from './door.ts';

import { Hopper, ready, TRAY_LIMIT } from './hopper.ts';

function mint() {
  const face = document.createElement('canvas');
  face.width = face.height = 128;
  const c = face.getContext('2d')!;
  c.translate(64, 64);
  c.fillStyle = '#cec8b5';
  c.fillRect(-64, -64, 128, 128);
  for (const [r, ink] of [
    [60, '#fff9de'],
    [55, '#756c60'],
    [46, '#fffbe7'],
    [43, '#786d59'],
  ] as const) {
    c.strokeStyle = ink;
    c.lineWidth = 3;
    c.beginPath();
    c.arc(0, 0, r, 0, Math.PI * 2);
    c.stroke();
  }
  c.save();
  c.fillStyle = '#6b675c';
  for (let i = 0; i < 32; i++) {
    c.rotate(Math.PI / 16);
    c.fillRect(-1, 48, 3, 5);
  }
  c.restore();
  c.textAlign = 'center';
  c.font = 'bold 68px Gauge, sans-serif';
  for (const [dy, ink] of [
    [2, '#fff'],
    [-1, '#665d51'],
  ] as const) {
    c.fillStyle = ink;
    c.fillText('S', 0, 24 + dy);
  }
  const map = new T.CanvasTexture(face);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const metal = new T.MeshStandardMaterial({ map, metalness: 0.74, roughness: 0.32 });
  const edge = new T.MeshStandardMaterial({ color: '#97876b', metalness: 0.88, roughness: 0.39 });
  return new T.InstancedMesh(new T.CylinderGeometry(12.5, 12.5, 1.6, 32), [edge, metal, metal], TRAY_LIMIT);
}

export async function createTray(scene: T.Scene) {
  await ready;
  const hopper = new Hopper();
  const mesh = mint();
  mesh.name = 'BASE.medals';
  mesh.count = 0;
  mesh.frustumCulled = false;
  scene.add(mesh);
  const pose = new T.Object3D();
  function tick(now: number) {
    if (!hopper.advance(now)) return;
    mesh.count = hopper.coins.length;
    hopper.coins.forEach((coin, i) => {
      const { x, y, z } = coin.translation();
      const q = coin.rotation();
      pose.position.set(x * 10, envelope.bottom + y * 10, z * 10);
      pose.quaternion.set(q.x, q.y, q.z, q.w);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }
  return {
    sync: (total: number, paid = 0, interval = 90, delay = 0) =>
      hopper.sync(total, paid, performance.now(), interval, delay),
    tick,
  };
}
