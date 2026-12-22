/**
 * The galleries of the mine (docs/specs/presentation.md), lit by mine-light.ts: the ride through a timbered passage that ends
 *  0 — at the mouth (an evening sky) or, further in, in blue darkness;
 *  1 — at the great gate of the deep;
 *  2 — at the rock face to be broken: the CZ, and the three games of the 掘削3連, each from its own place.
 * What a room shows depends only on the stage already on the screen.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BgParams } from './bg.ts';
import { at, BAYS, crystal, K, mineWorld, pitch, put } from './mine-light.ts';

/** where each room ends, and how far the way goes on behind the camera's near stones */
const ENDS = [new THREE.Vector3(0, 0.7, -19), new THREE.Vector3(0, 0.75, -11), new THREE.Vector3(0, 0.6, -7.6)];

/** one bay: a timber frame, its lanterns, the rails */
function bay() {
  const l: THREE.BufferGeometry[] = [];
  for (const s of [-1, 1]) {
    const x = s * 3.92;
    put(l, new THREE.BoxGeometry(0.38, 5.7, 0.42), K.wood, x, 1.2, 0);
    put(l, new THREE.BoxGeometry(0.2, 2.5, 0.26).rotateZ(s * -0.76), K.wood, x - s * 0.82, 3.05, 0);
    for (const y of [-0.9, 2.3, 3.72]) put(l, new THREE.BoxGeometry(0.46, 0.12, 0.5), K.steel, x, y, 0);
    put(l, new THREE.BoxGeometry(0.52, 0.06, 0.08), K.brass, x - s * 0.35, 1.92, 0);
    const lx = x - s * 0.56;
    put(l, new THREE.CylinderGeometry(0.1, 0.1, 0.3, 8), K.lamp, lx, 1.58, 0);
    put(l, new THREE.CylinderGeometry(0.15, 0.15, 0.06, 8), K.brass, lx, 1.4, 0);
    put(l, new THREE.ConeGeometry(0.19, 0.16, 8), K.brass, lx, 1.81, 0);
    put(l, new THREE.BoxGeometry(0.05, 0.1, pitch), K.steel, s * 0.76, -1.38, 0);
    put(l, new THREE.BoxGeometry(0.11, 0.035, pitch), K.steel, s * 0.76, -1.32, 0);
  }
  for (let i = 0; i < 5; i++) put(l, new THREE.BoxGeometry(2.2 + 0.2 * at(i, 51), 0.11, 0.2).rotateY(0.04 * (at(i, 52) - 0.5)), K.wood, 0, -1.47, ((i - 2) * pitch) / 5);
  put(l, new THREE.BoxGeometry(8.4, 0.34, 0.46), K.wood, 0, 4, 0);
  return mergeGeometries(l);
}

/** a stretch of the passage: rough walls and roof, a wet floor, loose rock, stones grown on both sides */
function passage(len: number) {
  const list: THREE.BufferGeometry[] = [];
  const g = new THREE.PlaneGeometry(1, 1, 26, 26);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) + 0.5;
    const z = (p.getX(i) + 0.5) * -len;
    const a = -0.16 * Math.PI + v * 1.32 * Math.PI;
    const w = (z / len) * Math.PI * 2;
    const n = 0.3 * Math.sin(a * 5 + 2 * Math.sin(w * 2)) + 0.2 * Math.sin(a * 9 + w * 5) + 0.16 * Math.sin(a * 17 - w * 8);
    // squarer than a circle: posts stand in front of it
    const [x, y] = [Math.cos(a), Math.sin(a)];
    const r = (1 / (Math.abs(x) ** 3 + Math.abs(y) ** 3) ** (1 / 3)) * (1 + 0.1 * n);
    p.setXYZ(i, x * r * 4.75 + 0.35 * n * Math.sign(x), y * r * 4.1 + 0.75, z);
  }
  const walls = g.toNonIndexed();
  walls.computeVertexNormals();
  const uv = walls.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 5, uv.getY(i) * 4);
  put(list, walls, K.rock, 0, 0, 0, true);
  put(list, new THREE.PlaneGeometry(11, len, 1, 1).rotateX(-Math.PI / 2), K.floor, 0, -1.54, -len / 2);
  for (let i = 0; i < 26; i++) {
    const s = i % 2 ? 1 : -1;
    const g = new THREE.DodecahedronGeometry(0.22 + 0.34 * at(i, 61)).rotateX(at(i, 62) * 3).rotateY(at(i, 63) * 3).toNonIndexed();
    g.computeVertexNormals();
    put(list, g, K.rock, s * (3.5 + 0.9 * at(i, 64)), -1.5, -len * at(i, 65));
  }
  for (let i = 0; i < 34; i++) {
    const s = i % 2 ? 1 : -1;
    const r = 0.09 + 0.11 * at(i, 71);
    put(list, crystal(r, r * (4.5 + 3.5 * at(i, 72))).rotateZ(s * (0.75 * at(i, 73) - 0.1)).rotateX(0.7 * (at(i, 74) - 0.5)), K.ruby, s * (3 + 1.1 * at(i, 75)), -1.56, -len * at(i, 76));
  }
  for (let i = 0; i < 12; i++) {
    const s = i % 2 ? 1 : -1;
    const r = 0.14 + 0.14 * at(i, 81);
    put(list, crystal(r, r * 6.5).rotateZ(s * (1.7 + 0.5 * at(i, 82))), K.azure, s * (4.95 - 0.15 * at(i, 83)), 0.5 + 2.6 * at(i, 84), -len * at(i, 85));
  }
  return mergeGeometries(list);
}

/** the gate of the deep: a wheel of brass around a cut stone */
function gate() {
  const frame: THREE.BufferGeometry[] = [];
  const wheel: THREE.BufferGeometry[] = [];
  put(frame, new THREE.PlaneGeometry(16, 14), K.rock, 0, 0.6, -0.7);
  put(frame, new THREE.TorusGeometry(3.25, 0.24, 10, 72), K.brass);
  put(frame, new THREE.TorusGeometry(2.9, 0.05, 6, 72), K.lamp);
  put(wheel, new THREE.TorusGeometry(2.62, 0.14, 8, 64), K.brass);
  put(wheel, new THREE.TorusGeometry(1.28, 0.12, 8, 48), K.brass);
  put(wheel, new THREE.CircleGeometry(2.6, 48), K.steel, 0, 0, -0.25);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    put(wheel, new THREE.BoxGeometry(1.35, 0.13, 0.16).rotateZ(a), K.brass, Math.cos(a) * 1.95, Math.sin(a) * 1.95, 0);
    const g = new THREE.OctahedronGeometry(0.2).toNonIndexed();
    g.computeVertexNormals();
    put(frame, g, K.ruby, Math.cos(a + 0.26) * 3.25, Math.sin(a + 0.26) * 3.25, 0.22);
  }
  const stone = new THREE.IcosahedronGeometry(1.12, 1).scale(1, 1, 0.62).toNonIndexed();
  stone.computeVertexNormals();
  put(wheel, stone, K.hero, 0, 0, 0.1);
  return [mergeGeometries(frame), mergeGeometries(wheel)];
}

/** the rock that closes the way, braced with iron and brass */
function face() {
  const list: THREE.BufferGeometry[] = [];
  const g = new THREE.PlaneGeometry(10.5, 7.4, 26, 18);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    p.setXYZ(i, x + 0.16 * Math.sin(y * 5 + x), y + 0.16 * Math.cos(x * 4), 0.9 * Math.exp(-(x * x + y * y) / 7) + 0.34 * Math.sin(x * 2.1 + 1.7 * Math.sin(y * 1.6)) * Math.cos(y * 1.9) + 0.2 * Math.sin(x * 5.3 + y * 4.1));
  }
  const rockFace = g.toNonIndexed();
  rockFace.computeVertexNormals();
  put(list, rockFace, K.face);
  for (const s of [-1, 1]) {
    put(list, new THREE.BoxGeometry(0.4, 7, 0.5), K.wood, s * 3.7, 0, 0.9);
    for (const y of [-1.3, 0.6, 2.4]) put(list, new THREE.BoxGeometry(0.62, 0.2, 0.66), K.brass, s * 3.7, y, 0.92);
    for (let i = 0; i < 6; i++) put(list, crystal(0.13 + 0.12 * at(i, 91), 0.9 + 0.9 * at(i, 92)).rotateZ(-s * (0.2 + 0.7 * at(i, 93))), K.ruby, s * (1.7 + 1.6 * at(i, 94)), -2.2, 0.9 + 0.5 * at(i, 95));
  }
  put(list, new THREE.BoxGeometry(8.2, 0.42, 0.5), K.wood, 0, 3.05, 0.9);
  return mergeGeometries(list);
}

/** where the camera stands for each game of the 掘削3連, and what it looks at: from the foot of the face, from the side, right before the stone */
const CUTS = [
  { from: [0, 0.15, -0.9], to: [0, 0.35, -7.6], roll: 0 },
  { from: [-1.7, -0.75, -1.6], to: [0.5, 0.75, -7.6], roll: -0.05 },
  { from: [2.35, 1.0, -3.2], to: [-0.5, 0.35, -7.6], roll: 0.07 },
  { from: [0, 0.05, -4.2], to: [0, 0.5, -7.6], roll: 0 },
] as const;

export function gallery(aspect: number, height: number) {
  const w = mineWorld(64, aspect, height);
  const { u, calm, cam } = w;
  u.lampX.value = 3.36;
  u.lampY.value = 1.58;
  w.solid(bay(), BAYS, pitch);
  w.solid(passage(22), 2, 22);
  const rooms = ENDS.map(() => w.root.add(new THREE.Group()).children.at(-1) as THREE.Group);
  const way = mergeGeometries([(() => {
    const l: THREE.BufferGeometry[] = [];
    put(l, new THREE.PlaneGeometry(15, 11), K.sky);
    return l[0];
  })()]);
  w.solid(way, 1, 0, rooms[0]).setPosition(ENDS[0].x, ENDS[0].y + 0.6, ENDS[0].z - 1);
  const [frame, wheel] = gate();
  w.solid(frame, 1, 0, rooms[1]).setPosition(ENDS[1]);
  const turning = w.solid(wheel, 1, 0, rooms[1]);
  w.solid(face(), 1, 0, rooms[2]).setPosition(0, 0.9, ENDS[2].z);
  w.sheet(0, ENDS[0].clone().setZ(-17), 17, 17, -38, rooms[0]);
  w.sheet(0, ENDS[1].clone().setZ(-11.5), 15, 15, -36, rooms[1]);
  w.lanterns();
  w.embers(260, 9, 6);

  const ahead = new THREE.Vector3();
  const e = new THREE.Euler();
  let cut = -1;
  let cutAt = 0;
  return {
    mesh: w.root,
    /** lets `draw` send every room to the GPU, so entering one later costs nothing */
    prepare(draw: () => void) {
      rooms.forEach((r) => (r.visible = true));
      draw();
    },
    update(t: number, distance: number, p: BgParams, shake: THREE.Vector2) {
      const s = t / 1000;
      const { room } = p;
      rooms.forEach((r, i) => (r.visible = i === room));
      w.moment(s, distance, p);
      const gem = u.gem.value;
      u.sun.value.copy(ENDS[room]);
      u.lampPower.value = 4.4;
      u.outside.value = p.inner ? 0 : 1;
      u.veins.value = Math.max(0, p.veinGlow - 0.9);
      u.fogStart.value = 5;
      u.fogEnd.value = 27;
      if (room === 0 && !p.inner) {
        // the mouth: evening light comes in from the sky ahead
        u.sunColor.value.set(3.4, 1.55, 0.62);
        u.fogFar.value.set(0.62, 0.25, 0.12);
        u.fogNear.value.set(0.05, 0.028, 0.045);
        u.fill.value.set(0.3, 0.24, 0.34);
        u.azure.value.set(0.05, 0.2, 0.62);
        u.skyLow.value.set(1.7, 0.62, 0.2);
        u.skyHigh.value.set(0.2, 0.13, 0.42);
      } else if (room === 0) {
        // further in: blue dark, the lanterns are the light
        u.sunColor.value.set(0.35, 0.95, 2.3);
        u.fogFar.value.set(0.03, 0.2, 0.5);
        u.fogNear.value.set(0.006, 0.014, 0.05);
        u.fill.value.set(0.1, 0.2, 0.5);
        u.azure.value.set(0.02, 0.16, 0.8);
        u.skyLow.value.set(0.1, 0.55, 1.3);
        u.skyHigh.value.set(0.02, 0.08, 0.3);
      } else {
        // the deep: everything takes the stone's colour; `veinGlow` tells the upper stage from the lower
        const k = 0.75 + 0.45 * p.veinGlow;
        u.sunColor.value.set(0.7, 0.34, 0.12).addScaledVector(gem, 3 * k);
        u.fogFar.value.set(0.04, 0.012, 0.012).addScaledVector(gem, 0.4 * k);
        u.fogNear.value.set(0.02, 0.006, 0.016);
        u.fill.value.set(0.12, 0.07, 0.16).addScaledVector(gem, 0.22 * k);
        u.azure.value.copy(gem);
        u.lampPower.value = 3.6;
      }
      const sway = calm ? 0 : Math.sin(s * 0.37);
      if (room === 2) {
        if (cut !== p.cut) {
          cut = p.cut;
          cutAt = t;
        }
        // the face is lit from where the player stands, the cracks light the rest
        u.sun.value.set(0, 1.4, -2.6);
        u.sunColor.value.set(0.95, 0.5, 0.26).addScaledVector(gem, 0.5 + 1.2 * p.crack);
        const c = CUTS[cut] ?? CUTS[0];
        const push = calm ? 0 : 0.07 * Math.min(1, (t - cutAt) / 4500);
        const [fx, fy, fz] = c.from;
        const [tx, ty, tz] = c.to;
        cam.position.set(fx + (tx - fx) * push + 0.08 * sway, fy + (ty - fy) * push + (calm ? 0 : 0.03 * Math.sin(s * 0.7)), fz + (tz - fz) * push);
        cam.up.set(c.roll + 0.01 * sway, 1, 0);
        cam.lookAt(ahead.set(tx, ty, tz));
      } else {
        cut = -1;
        cam.position.set(0.3 * sway, 0.12 + (calm ? 0 : 0.05 * Math.sin(s * 0.53)) + w.knock(distance), 0);
        cam.up.set(0.022 * (calm ? 0 : Math.sin(s * 0.37 + 1.2)), 1, 0);
        cam.lookAt(ahead.set(calm ? 0 : 0.4 * Math.sin(s * 0.37 + 0.6), 0.55, -14));
      }
      w.aim(shake);
      turning.makeRotationFromEuler(e.set(0, 0, s * (0.12 + 0.12 * p.veinGlow))).setPosition(ENDS[1]);
    },
  };
}
