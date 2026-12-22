import * as T from 'three';
import { Hopper, ready, TRAY_LIMIT } from './hopper.ts';
import { SLIDE_MS, sliding, toTray } from './lender-chute.ts';
import { MedalBalance, SCOOP } from './medal-balance.ts';
import { blank, struckSteel } from './mint.ts';

/** medals that can be in the lending unit's chute at a time */
const CHUTE = 12;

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
    TRAY_LIMIT + CHUTE,
  );
  shadow.material.forceSinglePass = true;
  shadow.name = 'BASE.contact';
  return shadow;
}

export async function createTray(scene: T.Scene, floor: number, impact: NonNullable<Hopper['onHit']>) {
  await ready;
  Hopper.rehearse();
  const hopper = new Hopper();
  hopper.onHit = impact;
  const fine = blank(), coarse = blank(24);
  const steel = struckSteel();
  const light = steel.clone();
  light.normalMap = null;
  light.roughnessMap = null;
  light.roughness = 0.26;
  const mesh = new T.InstancedMesh(fine, steel, TRAY_LIMIT + SCOOP + CHUTE);
  const tint = new T.Color();
  const lifted: { position: T.Vector3; rotation: T.Quaternion }[] = [];
  let liftStart = 0;
  hopper.onCollect = (removed) => {
    liftStart = performance.now();
    lifted.length = 0;
    for (const coin of removed.slice(0, SCOOP)) {
      const p = coin.translation(), q = coin.rotation();
      lifted.push({
        position: new T.Vector3(p.x * 10, p.y * 10 + floor, p.z * 10),
        rotation: new T.Quaternion(q.x, q.y, q.z, q.w),
      });
    }
  };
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
  /**
   * Draw one vanishing medal in each finish. Without this the first medal of a session stops the
   * game for most of a second on a phone while its shader is built.
   */
  function prepare(draw: () => void) {
    mesh.setColorAt(0, tint.setScalar(1));
    mesh.setMatrixAt(0, pose.matrix.makeScale(0, 0, 0));
    shadow.setMatrixAt(0, pose.matrix);
    const counts = [mesh.count, shadow.count];
    mesh.count = shadow.count = 1;
    for (const [geometry, material] of [[coarse, light], [coarse, steel], [fine, steel]] as const) {
      mesh.geometry = geometry;
      mesh.material = material;
      draw();
    }
    [mesh.count, shadow.count] = counts;
    mesh.instanceMatrix.needsUpdate = shadow.instanceMatrix.needsUpdate = true;
  }
  let last = 0, pressure = 0, level = 0;
  function tick(now: number) {
    const dt = now - last;
    last = now;
    if (dt > 0 && dt < 250) pressure = T.MathUtils.clamp(pressure + (dt > 25 ? 2 : -1), 0, 90);
    let next = level;
    if (pressure >= 75) next = 2;
    else if (pressure < 15) next = 0;
    else if (level === 0 && pressure >= 35 || level === 2 && pressure < 55) next = 1;
    const changed = next !== level;
    level = next;
    if (!hopper.advance(now, snapshot, 6) && !lifted.length && !changed) return;
    mesh.geometry = level ? coarse : fine;
    mesh.material = level === 2 ? light : steel;
    shadow.visible = level < 2;
    pose.scale.setScalar(1);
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
      pose.position.y += floor;
      pose.quaternion.copy(rotation);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, tint.setScalar(0.88 + 0.12 * ((i * 0.381966) % 1)));
      if (shadow.visible && location.y < 3.9 && (!level || coin.isFixed())) {
        pose.position.y -= 0.49;
        pose.position.x += 0.45;
        pose.position.z -= 0.35;
        pose.updateMatrix();
        shadow.setMatrixAt(shadow.count++, pose.matrix);
      }
    });
    for (const { id, ms } of hopper.sliding().slice(0, CHUTE)) {
      const { lift } = sliding(id, Math.min(ms, SLIDE_MS), pose.position, pose.quaternion);
      toTray(pose.position).y += floor;
      pose.updateMatrix();
      mesh.setColorAt(mesh.count, tint.setScalar(0.3 + 0.6 * T.MathUtils.smoothstep(ms, 40, 150))); // out of the dark of the unit
      mesh.setMatrixAt(mesh.count++, pose.matrix);
      if (!shadow.visible) continue;
      pose.position.addScaledVector(lift, -0.6);
      pose.updateMatrix();
      shadow.setMatrixAt(shadow.count++, pose.matrix);
    }
    const t = T.MathUtils.clamp((now - liftStart) / 350, 0, 1);
    if (t === 1) lifted.length = 0;
    for (const [i, disc] of lifted.entries()) {
      pose.position.copy(disc.position);
      pose.position.y += Math.sin(t * Math.PI) * 58;
      pose.position.z += 145 * t * t;
      pose.position.x += (245 - disc.position.x) * t * t;
      pose.quaternion.copy(disc.rotation);
      pose.rotateX(t * (i % 5 - 2));
      pose.scale.setScalar(1 - t ** 5);
      pose.updateMatrix();
      mesh.setColorAt(mesh.count, tint.setScalar(0.95));
      mesh.setMatrixAt(mesh.count++, pose.matrix);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = shadow.instanceMatrix.needsUpdate = true;
  }
  return {
    balance: new MedalBalance(),
    sync: (total: number, paid = 0, interval = 90, delay = 0, lent = false) =>
      hopper.sync(total, paid, performance.now(), interval, delay, lent),
    tick,
    moving: () => hopper.moving || lifted.length > 0,
    prepare,
  };
}
