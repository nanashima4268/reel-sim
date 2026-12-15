import * as T from 'three';
import { envelope } from './door.ts';
import { Hopper, ready, TRAY_LIMIT } from './hopper.ts';
import { blank, struckSteel } from './mint.ts';

// Local contact occlusion just beneath each disc. Depth testing hides the
// centre and lets the soft rim fall onto lower layers without a shadow pass.
function contactShadows() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 96;
  const c = canvas.getContext('2d')!;
  const fade = c.createRadialGradient(48, 48, 0, 48, 48, 48);
  fade.addColorStop(0, '#000b');
  fade.addColorStop(0.74, '#000a');
  fade.addColorStop(0.86, '#0005');
  fade.addColorStop(1, '#0000');
  c.fillStyle = fade;
  c.fillRect(0, 0, 96, 96);
  const geometry = new T.PlaneGeometry(31, 31).rotateX(-Math.PI / 2);
  const shadow = new T.InstancedMesh(
    geometry,
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(canvas),
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
    }),
    TRAY_LIMIT,
  );
  shadow.material.forceSinglePass = true;
  shadow.name = 'BASE.contact';
  return shadow;
}

export async function createTray(scene: T.Scene) {
  await ready;
  const hopper = new Hopper();
  const mesh = new T.InstancedMesh(blank(), struckSteel(), TRAY_LIMIT);
  const shadow = contactShadows();
  mesh.name = 'BASE.medals';
  mesh.count = shadow.count = 0;
  mesh.frustumCulled = shadow.frustumCulled = false;
  scene.add(mesh, shadow);
  const pose = new T.Object3D();
  const rotation = new T.Quaternion();
  const location = new T.Vector3();
  const previous = new WeakMap<Hopper['coins'][number], { p: T.Vector3; q: T.Quaternion }>();
  function snapshot() {
    for (const coin of hopper.coins) {
      if (coin.isFixed()) continue;
      let saved = previous.get(coin);
      if (!saved) {
        saved = { p: new T.Vector3(), q: new T.Quaternion() };
        previous.set(coin, saved);
      }
      const p = coin.translation(),
        q = coin.rotation();
      saved.p.set(p.x, p.y, p.z);
      saved.q.set(q.x, q.y, q.z, q.w);
    }
  }
  function tick(now: number) {
    if (!hopper.advance(now, snapshot)) return;
    mesh.count = hopper.coins.length;
    shadow.count = 0;
    hopper.coins.forEach((coin, i) => {
      const { x, y, z } = coin.translation(),
        q = coin.rotation();
      location.set(x, y, z);
      rotation.set(q.x, q.y, q.z, q.w);
      const saved = previous.get(coin);
      if (saved && !coin.isFixed()) {
        location.lerp(saved.p, 1 - hopper.fraction);
        rotation.slerp(saved.q, 1 - hopper.fraction);
      }
      pose.position.copy(location).multiplyScalar(10);
      pose.position.y += envelope.bottom;
      pose.quaternion.copy(rotation);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      if (location.y < 3.1) {
        pose.position.y -= 0.49;
        pose.position.x += 0.45;
        pose.position.z -= 0.35;
        pose.updateMatrix();
        shadow.setMatrixAt(shadow.count++, pose.matrix);
      }
    });
    mesh.instanceMatrix.needsUpdate = shadow.instanceMatrix.needsUpdate = true;
  }
  return {
    sync: (total: number, paid = 0, interval = 90, delay = 0) =>
      hopper.sync(total, paid, performance.now(), interval, delay),
    tick,
  };
}
