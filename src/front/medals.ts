import * as T from 'three';
import { Hopper, ready, TRAY_LIMIT } from './hopper.ts';
import { SLIDE_MS, sliding, toTray } from './lender-chute.ts';
import { MedalBalance, SCOOP } from './medal-balance.ts';
import { blank, struckSteel, surroundings } from './mint.ts';
import type { Neighbour } from './neighbours.ts';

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

/** a number of its own for each medal, 0 to 1 */
const own = (id: number, k: number) => {
  const s = Math.sin(id * 127.1 + k * 311.7) * 43758.5453;
  return s - Math.floor(s);
};
const OVER = new T.Quaternion(1, 0, 0, 0);

/** `front`: the cabinet over the tray, in its millimetres: underside of the deck, how far that reaches out, width */
export async function createTray(scene: T.Scene, floor: number, front: { deck: number; reach: number; width: number }, heard: { impact: NonNullable<Hopper['onHit']>; touch: (id: number) => void; scoop: (n: number) => void }) {
  await ready.catch((e) => {
    // its file is gone, as with a missing script: a new version may have been published (index.html, bootFailed)
    window.dispatchEvent(new Event('vite:preloadError'));
    throw e;
  });
  Hopper.rehearse();
  const hopper = new Hopper();
  hopper.onHit = heard.impact;
  hopper.onTouch = heard.touch;
  const fine = blank(), coarse = blank(28);
  const around = surroundings();
  around.front.value.set(floor, front.deck, front.reach, front.width / 2);
  const steel = struckSteel(around);
  // for when drawing is slow: the same steel without its relief
  const light = steel.clone();
  light.onBeforeCompile = steel.onBeforeCompile;
  light.customProgramCacheKey = steel.customProgramCacheKey;
  light.normalMap = null;
  const mesh = new T.InstancedMesh(fine, steel, TRAY_LIMIT + SCOOP + CHUTE);
  const tint = new T.Color();
  const lifted: { id: number; position: T.Vector3; rotation: T.Quaternion }[] = [];
  let liftStart = 0;
  hopper.onCollect = (removed) => {
    liftStart = performance.now();
    lifted.length = 0;
    if (removed.length === SCOOP) heard.scoop(SCOOP);
    for (const coin of removed.slice(0, SCOOP)) {
      const p = coin.translation(), q = coin.rotation();
      lifted.push({
        id: coin.userData as number,
        position: new T.Vector3(p.x * 10, p.y * 10 + floor, p.z * 10),
        rotation: new T.Quaternion(q.x, q.y, q.z, q.w),
      });
    }
  };
  const shadow = contactShadows();
  mesh.name = 'BASE.medals';
  const look = new T.InstancedBufferAttribute(new Float32Array(2 * mesh.instanceMatrix.count), 2);
  look.setUsage(T.DynamicDrawUsage);
  fine.setAttribute('look', look);
  coarse.setAttribute('look', look);
  /** one more medal, where `pose` is: which side is up and how bright its steel is are its own; `sky` is what others leave it of the light */
  const put = (id: number, sky: number) => {
    if (own(id, 1) < 0.5) pose.quaternion.multiply(OVER);
    pose.updateMatrix();
    mesh.setMatrixAt(mesh.count, pose.matrix);
    mesh.setColorAt(mesh.count, tint.setRGB(1, 1 - 0.008 * own(id, 2), 1 - 0.022 * own(id, 2)));
    look.setXY(mesh.count++, 0.86 + 0.14 * own(id, 3), sky);
  };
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
   * Draw one vanishing medal in each finish (`draw` may take a while). Without this the first medal of a session stops the
   * game for most of a second on a phone while its shader is built.
   */
  async function prepare(draw: () => void | Promise<void>) {
    mesh.setColorAt(0, tint.setScalar(1));
    look.setXY(0, 1, 1);
    mesh.setMatrixAt(0, pose.matrix.makeScale(0, 0, 0));
    shadow.setMatrixAt(0, pose.matrix);
    const counts = [mesh.count, shadow.count];
    mesh.count = shadow.count = 1;
    for (const [geometry, material] of [[coarse, light], [coarse, steel], [fine, steel]] as const) {
      mesh.geometry = geometry;
      mesh.material = material;
      await draw();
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
    mesh.count = 0;
    shadow.count = 0;
    const places = hopper.coins.map((c) => c.translation());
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
      // how much of it others cover
      let over = 0;
      for (const p of places) {
        const up = p.y - y;
        if (up < 0.08) continue;
        const away = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (away < 6.25) over += (1 - away / 6.25) * Math.min(1, up * 4);
      }
      pose.position.copy(location).multiplyScalar(10);
      pose.position.y += floor;
      pose.quaternion.copy(rotation);
      put((coin.userData as number) ?? i, 0.35 + 0.65 / (1 + 0.55 * over));
      pose.quaternion.copy(rotation);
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
      rotation.copy(pose.quaternion);
      put(id, 0.2 + 0.8 * T.MathUtils.smoothstep(ms, 40, 150)); // out of the dark of the unit
      if (!shadow.visible) continue;
      pose.quaternion.copy(rotation);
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
      put(disc.id, 1);
    }
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    look.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = shadow.instanceMatrix.needsUpdate = true;
  }
  return {
    /** the cabinet the medals mirror: its picture at rest, taken before any game (neighbours.ts) */
    mirror(n: Neighbour) {
      around.photo.value = n.photos[0];
      around.view.value.copy(n.view);
    },
    balance: new MedalBalance(),
    sync: (total: number, paid = 0, interval = 90, delay = 0, lent = false) =>
      hopper.sync(total, paid, performance.now(), interval, delay, lent),
    tick,
    moving: () => hopper.moving || lifted.length > 0,
    prepare,
  };
}
