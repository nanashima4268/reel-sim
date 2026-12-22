/**
 * The AT's picture (docs/specs/presentation.md): a trestle through a vast cave toward one giant ruby, the hero of the screen.
 * Lit by mine-light.ts.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';
import { at, BAYS, crystal, K, mineWorld, pitch, put } from './mine-light.ts';

/** where the stone hangs */
const HERO = new THREE.Vector3(0, 1.6, -14.5);

/** one bay of the trestle: sleepers, rails, railing, a lantern on each side */
function trestle() {
  const l: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 6; i++) put(l, new THREE.BoxGeometry(2.5 + 0.2 * at(i, 1), 0.12, 0.24).rotateY(0.03 * (at(i, 2) - 0.5)), K.wood, 0, -1.5, ((i - 2.5) * pitch) / 6);
  for (const s of [-1, 1]) {
    put(l, new THREE.BoxGeometry(0.05, 0.1, pitch), K.steel, s * 0.72, -1.39, 0);
    put(l, new THREE.BoxGeometry(0.11, 0.035, pitch), K.steel, s * 0.72, -1.33, 0);
    put(l, new THREE.BoxGeometry(0.2, 0.26, pitch), K.wood, s * 1.12, -1.68, 0);
    put(l, new THREE.BoxGeometry(0.14, 1.5, 0.14), K.wood, s * 1.62, -1, 0);
    put(l, new THREE.BoxGeometry(0.07, 0.07, pitch), K.wood, s * 1.62, -0.55, 0);
    put(l, new THREE.CylinderGeometry(0.018, 0.018, pitch, 5).rotateX(Math.PI / 2), K.brass, s * 1.62, -0.92, 0);
    put(l, new THREE.BoxGeometry(0.17, 0.05, 0.17), K.brass, s * 1.62, -0.24, 0);
    put(l, new THREE.CylinderGeometry(0.075, 0.075, 0.2, 8), K.lamp, s * 1.62, -0.1, 0);
    put(l, new THREE.ConeGeometry(0.13, 0.1, 8), K.brass, s * 1.62, 0.05, 0);
    put(l, new THREE.BoxGeometry(0.12, 5, 0.12).rotateZ(s * 0.18), K.wood, s * 1.6, -4.2, 0);
  }
  return mergeGeometries(l);
}

/** the giant ruby: a cluster around one tall crystal, pointed at both ends, and its gold rings */
function hero() {
  const stone: THREE.BufferGeometry[] = [];
  put(stone, crystal(1.5, 4.6), K.hero);
  put(stone, crystal(1.5, 3.4).rotateX(Math.PI), K.hero);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.399;
    const up = i % 3 ? 1 : -1;
    const h = 1.7 + 1.5 * at(i, 3);
    put(stone, crystal(0.36 + 0.34 * at(i, 4), h).rotateX(up > 0 ? 0.55 + 0.4 * at(i, 5) : Math.PI - 0.6).rotateY(a), K.hero, Math.sin(a) * 0.7, 0.2 * up, Math.cos(a) * 0.7);
  }
  const rings: THREE.BufferGeometry[] = [];
  const ring = (r: number, tube: number, teeth: number) => {
    const p: THREE.BufferGeometry[] = [];
    put(p, new THREE.TorusGeometry(r, tube, 8, 96), K.brass);
    put(p, new THREE.TorusGeometry(r * 0.93, tube * 0.45, 6, 96), K.lamp);
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      put(p, new THREE.BoxGeometry(tube * 3.4, tube * 2.2, tube * 1.6).rotateZ(a), K.brass, Math.cos(a) * (r + tube * 1.6), Math.sin(a) * (r + tube * 1.6), 0);
    }
    return mergeGeometries(p);
  };
  rings.push(ring(4.3, 0.12, 36), ring(3.35, 0.075, 0));
  return { stone: mergeGeometries(stone), rings };
}

/** a stretch of cave wall, `len` long and seamless along z, displaced by turning noise */
function caveWall(len: number) {
  const nu = 46;
  const nv = 40;
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const v = p.getY(i) + 0.5;
    const a = -Math.PI / 2 + v * Math.PI * 2;
    const z = -u * len;
    const w = (z / len) * Math.PI * 2;
    const n = 1.5 * Math.sin(a * 3 + 1.4 * Math.sin(w)) + 0.9 * Math.sin(a * 7 + w * 2) + 0.7 * Math.sin(a * 13 - w * 3) + 0.45 * Math.sin(a * 23 + w * 5) + 0.8 * Math.sin(w * 2 + a * 2);
    const r = 11.5 + n;
    p.setXYZ(i, Math.cos(a) * r * 1.15, Math.sin(a) * r * (Math.sin(a) < 0 ? 0.95 : 0.72) + 1.5, z);
  }
  const f = g.toNonIndexed();
  f.computeVertexNormals();
  const list: THREE.BufferGeometry[] = [];
  // three turns of the picture along the stretch and seven around: it meets itself on every side
  for (let i = 0; i < f.attributes.uv.count; i++) f.attributes.uv.setXY(i, f.attributes.uv.getX(i) * 3, f.attributes.uv.getY(i) * 7);
  put(list, f, K.rock, 0, 0, 0, true);
  // stones and hanging rock grown on the wall
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const y = -3.4 + 7 * at(i, 1);
    const x = s * (8.6 + 1.6 * at(i, 2) - 0.12 * y * y * 0.4);
    const r = 0.16 + 0.24 * at(i, 6);
    put(list, crystal(r, r * (4 + 3 * at(i, 5))).rotateZ(s * (0.5 + 0.8 * at(i, 4))).rotateY(at(i, 7)), K.ruby, x, y, -len * at(i, 3));
  }
  for (let i = 0; i < 12; i++) {
    const h = 1.2 + 2.6 * at(i, 11);
    const c = new THREE.ConeGeometry(0.3 + 0.4 * at(i, 12), h, 7, 1).rotateX(Math.PI).toNonIndexed();
    c.computeVertexNormals();
    put(list, c, K.rock, -7 + 14 * at(i, 13), 8.4 - h / 2, -len * at(i, 14));
  }
  return mergeGeometries(list);
}

export function cavern(aspect: number, height: number) {
  const w = mineWorld(58, aspect, height);
  const { u, solid, sheet } = w;
  u.sun.value.copy(HERO);
  u.lampX.value = 1.62;
  u.lampY.value = -0.1;
  u.fogNear.value.set(0.012, 0.016, 0.06);
  u.fogStart.value = 7;
  u.fogEnd.value = 40;

  const h = hero();
  solid(trestle(), BAYS, pitch);
  const stone = solid(h.stone, 1, 0);
  const rings = h.rings.map((r) => solid(r, 1, 0));
  // loose stones drifting past the bridge
  const shards: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 22; i++) {
    const g = new THREE.OctahedronGeometry(0.09 + 0.15 * at(i, 21)).scale(1, 1.6, 1).rotateX(at(i, 22) * 3).rotateZ(at(i, 23) * 3).toNonIndexed();
    g.computeVertexNormals();
    put(shards, g, K.ruby, (i % 2 ? 1 : -1) * (3.4 + 3.6 * at(i, 24)), -1.6 + 4.6 * at(i, 25), -22 * at(i, 26));
  }
  solid(mergeGeometries(shards), 2, 22);
  solid(caveWall(22), 3, 22);
  sheet(0, new THREE.Vector3(0, HERO.y, HERO.z - 3), 27, 27, -38);
  for (const [x, z, w] of [[-7.4, -21, 1.9], [8.6, -25, 2.6], [-11.5, -29, 2.2]]) sheet(1, new THREE.Vector3(x, 1.5, z), w, 15, -37);
  w.lanterns();
  w.embers(300, 15, 9);

  const { calm } = w;
  const ahead = new THREE.Vector3();
  const e = new THREE.Euler();
  /** 0 = the ride, 1 = the last games of a set: the lanterns sink and the view closes in on the stone */
  let tense = 0;
  let last = -1;
  return {
    mesh: w.root,
    update(t: number, distance: number, p: BgParams, shake: THREE.Vector2) {
      const s = t / 1000;
      const dt = last < 0 || Math.abs(s - last) > 1 ? 9 : s - last;
      last = s;
      tense += (p.tense - tense) * (1 - Math.exp(-dt / 0.45));
      w.moment(s, distance, p);
      u.sunColor.value.set(1.1, 0.7, 0.23).addScaledVector(u.gem.value, 2.2 + 0.8 * tense);
      u.fogFar.value.set(0.03, 0.028, 0.04).addScaledVector(u.gem.value, 0.42);
      u.fill.value.set(0.14, 0.24, 0.62).multiplyScalar(1 - 0.45 * tense);
      u.lampPower.value = 1.7 * (1 - 0.6 * tense);
      // the cart leans into slow bends and knocks over the rail joints
      const sway = calm ? 0 : Math.sin(s * 0.37);
      w.cam.position.set(0.5 * sway, 0.32 + (calm ? 0 : 0.1 * Math.sin(s * 0.53)) + w.knock(distance) + 0.35 * tense, -3.2 * tense);
      w.cam.up.set(calm ? 0 : 0.035 * Math.sin(s * 0.37 + 1.2), 1, 0);
      w.cam.lookAt(ahead.set(calm ? 0 : 0.9 * Math.sin(s * 0.37 + 0.6), 0.75 + 0.35 * tense, -16));
      w.aim(shake);
      const y = HERO.y + 0.18 * Math.sin(s * 0.9);
      stone.makeRotationFromEuler(e.set(0.06 * Math.sin(s * 0.7), s * 0.32, 0.1)).setPosition(0, y - 0.3, HERO.z);
      rings[0].makeRotationFromEuler(e.set(0.42, 0.2 * Math.sin(s * 0.3), s * 0.22)).setPosition(0, y, HERO.z);
      rings[1].makeRotationFromEuler(e.set(-0.7, 0.5 + s * 0.27, 0)).setPosition(0, y, HERO.z);
    },
  };
}
