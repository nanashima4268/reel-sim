import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HallLook } from '../hall.ts';
import { merge } from '../hall-props.ts';
import { FRAME as F } from './chassis.ts';

/**
 * What the ball lending unit (hall-lender.ts) has before the machine: the tray under the lower tray that counts the
 * balls let into it, and the jointed arm that pours balls into the upper tray. How makers build them, and the outer
 * size of 428 × 392 mm: docs/research/hall.md; the shapes are our own. In the machine's millimetres.
 */
export const UNIT = { x: -F.half - 45, y: F.top - 1.5, z: 14 };
/** the counting tray from above, [x, z]: a neck from the unit, then the bowl under the drain (deck-shape.ts BOWL) */
const LINE: [number, number, number][] = [
  [UNIT.x + 1, 24, 1], [UNIT.x + 1, 92, 14], [-222, 96, 26], [-192, 150, 30], [-164, 202, 24], [-96, 214, 40], [34, 214, 40], [100, 202, 24], [123, 160, 26], [123, 44, 4], [-206, 44, 3], [-212, 24, 3],
];
export const COUNTER = { floor: F.bottom + 14, rim: F.bottom + 62, x0: -190, x1: 116, z0: 50, z1: 204 };
/** where the arm lets its balls fall into the upper tray */
export const SPOUT = { x: -164, y: -214, z: 84 };

/** a closed line with its corners rounded; `inset` moves every side inward */
function round(points: [number, number, number][], inset = 0) {
  const n = points.length;
  const at = points.map(([x, z, r], i) => {
    const [a, b] = [points[(i + n - 1) % n], points[(i + 1) % n]];
    const side = (p: number[], q: number[]) => {
      const [dx, dz] = [q[0] - p[0], q[1] - p[1]];
      const l = Math.hypot(dx, dz);
      return { nx: dz / l, nz: -dx / l, dx: dx / l, dz: dz / l };
    };
    const [s, t] = [side(a, [x, z]), side([x, z], b)];
    // the line runs with its inside on the right
    const k = inset / (1 + s.nx * t.nx + s.nz * t.nz);
    return { x: x + (s.nx + t.nx) * k, z: z + (s.nz + t.nz) * k, r: Math.max(1, r - inset * 0.5) };
  });
  const shape = new T.Shape();
  at.forEach((p, i) => {
    const [a, b] = [at[(i + n - 1) % n], at[(i + 1) % n]];
    const toward = (q: { x: number; z: number }) => {
      const l = Math.hypot(q.x - p.x, q.z - p.z);
      const k = Math.min(p.r, l * 0.48) / l;
      return [p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k] as const;
    };
    const [from, to] = [toward(a), toward(b)];
    i ? shape.lineTo(...from) : shape.moveTo(...from);
    shape.quadraticCurveTo(p.x, p.z, ...to);
  });
  shape.closePath();
  return shape;
}
/** an outline from above standing between two heights */
function stand(shape: T.Shape, y0: number, y1: number, bevel = 2) {
  const g = new T.ExtrudeGeometry(shape, { depth: y1 - y0 - 2 * bevel, bevelSize: bevel, bevelThickness: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 10 });
  // drawn with z as its second axis: turned so that it stands up
  return g.rotateX(Math.PI / 2).translate(0, y1 - bevel, 0);
}

/** the parts in the unit's own millimetres, one mesh for each material */
export function beforeMachine(look: HallLook): T.Mesh[] {
  const group = new T.Group();
  const gloss = new T.MeshPhysicalMaterial({ color: '#15161b', roughness: 0.3, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const satin = new T.MeshPhysicalMaterial({ color: '#26282e', roughness: 0.5 });
  const pit = new T.MeshPhysicalMaterial({ color: '#060607', roughness: 0.9 });
  const steel = new T.MeshPhysicalMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.22 });
  const lamp = new T.MeshPhysicalMaterial({ color: '#8d9092', roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.12, emissive: look.lamp, emissiveIntensity: 1.1 });
  const add = (m: T.Material, g: T.BufferGeometry, x = 0, y = 0, z = 0) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    group.add(o);
    return o;
  };
  const block = (m: T.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 2) =>
    add(m, new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 3, Math.min(r, (x1 - x0) / 2.01, (y1 - y0) / 2.01, (z1 - z0) / 2.01)), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  const post = (m: T.Material, x: number, y0: number, y1: number, z: number, r: number, top = r) => add(m, new T.CylinderGeometry(top, r, y1 - y0, 32), x, (y0 + y1) / 2, z);

  // --- the counting tray: its foot on the ledge, the body with a hollow, and a lip of soft flaps round the front
  const { floor, rim } = COUNTER;
  add(satin, stand(round(LINE, 4), F.bottom + 0.6, F.bottom + 9, 1));
  const bowl = LINE.slice(2, 10);
  const body = round(LINE);
  const hollow: [number, number, number][] = [[-196, 108, 18], ...bowl.slice(1, 7), [123, 50, 12], [-196, 50, 6]];
  const hole = round(hollow, 9);
  body.holes.push(new T.Path(hole.getPoints(10).reverse()));
  add(gloss, stand(body, F.bottom + 8, rim - 8));
  const inside = new T.MeshPhysicalMaterial({ color: '#141519', roughness: 0.62 });
  add(inside, stand(round(hollow, 5), floor - 3, floor, 1)); // the floor
  // it falls toward the mouth of the counter at the left
  const chute = new T.PlaneGeometry(300, 150, 12, 6).rotateX(-Math.PI / 2);
  const p = chute.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    p.setY(i, 1 + 12 * (0.5 + x / 300) + 10 * Math.max(0, (p.getZ(i) - 10) / 75) ** 2);
    // its front corners are cut as the bowl's
    const side = Math.max(0, -112 - x, x - 100);
    p.setZ(i, Math.min(p.getZ(i), 75 - 1.6 * side));
  }
  chute.computeVertexNormals();
  add(inside, chute, -36, floor, 126);
  block(pit, -189, -168, floor + 1, floor + 22, 66, 118, 4);
  block(gloss, -190, -166, floor + 20, floor + 25, 62, 122, 2);
  // the neck's cover, and the seam where the bowl begins
  add(satin, stand(round([[UNIT.x + 6, 28, 2], [UNIT.x + 6, 84, 10], [-226, 88, 18], [-210, 116, 8], [-207, 52, 3], [-214, 28, 3]], 0), rim - 9, rim - 6, 0.8));
  // flaps: pieces of one soft lip that bend when the lower tray is close
  const line = round(LINE, 4.5).getSpacedPoints(520).filter((q) => q.y > 122 && q.x > -190);
  let from = 0;
  const lip: T.Vector2[][] = [];
  for (let i = 1, l = 0; i < line.length; i++) {
    l += line[i].distanceTo(line[i - 1]);
    if (l > 34 || i === line.length - 1) (lip.push(line.slice(from, i)), (from = i + 1), (l = 0));
  }
  for (const piece of lip) {
    if (piece.length < 3) continue;
    const pos: number[] = [];
    const [low, high, thick] = [rim - 10, rim + 10, 2.4];
    const cut = piece.map((q, i) => {
      const [a, b] = [piece[Math.max(0, i - 1)], piece[Math.min(piece.length - 1, i + 1)]];
      const l = a.distanceTo(b);
      const [nx, nz] = [(b.y - a.y) / l, -(b.x - a.x) / l]; // inward
      const lean = 2.5;
      return [[q.x, low, q.y], [q.x - nx * lean, high, q.y - nz * lean], [q.x + nx * (thick - lean), high, q.y + nz * (thick - lean)], [q.x + nx * thick, low, q.y + nz * thick]];
    });
    const quad = (a: number[], b: number[], c: number[], d: number[]) => pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let i = 1; i < cut.length; i++) for (let k = 0; k < 3; k++) quad(cut[i - 1][k], cut[i][k], cut[i][k + 1], cut[i - 1][k + 1]);
    quad(cut[0][0], cut[0][1], cut[0][2], cut[0][3]);
    const e = cut[cut.length - 1];
    quad(e[3], e[2], e[1], e[0]);
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.computeVertexNormals();
    add(satin, g);
  }
  // a line of light on the neck: green while it can count
  block(satin, UNIT.x + 6, UNIT.x + 78, F.bottom + 22, F.bottom + 40, 89, 95.5, 3);
  block(lamp, UNIT.x + 11, UNIT.x + 73, F.bottom + 28, F.bottom + 34, 92, 97, 2.4);

  // --- the arm: a collar on the unit, a joint, the channel with its lid, and the spout over the upper tray
  const { x: sx, y: sy, z: sz } = SPOUT;
  block(gloss, UNIT.x + 3, UNIT.x + 41, sy - 26, sy + 28, 14, 48, 5);
  block(satin, UNIT.x + 14, UNIT.x + 42, sy - 15, sy + 17, 40, 72, 4);
  const jx = UNIT.x + 32;
  post(gloss, jx, sy - 18, sy + 20, sz - 6, 17);
  post(satin, jx, sy + 20, sy + 23, sz - 6, 12, 11);
  post(steel, jx, sy + 23, sy + 24.4, sz - 6, 3.4, 2.8);
  block(gloss, jx + 4, sx + 4, sy - 11, sy + 11, sz - 13, sz + 13, 3);
  block(satin, jx + 20, sx - 8, sy + 10, sy + 14, sz - 11, sz + 11, 1.6);
  for (let i = 0; i < 5; i++) block(pit, jx + 27 + i * 16, jx + 36 + i * 16, sy - 5, sy + 6, sz + 12.4, sz + 13.3, 0.4); // windows
  block(gloss, sx - 14, sx + 16, sy - 16, sy + 16, sz - 16, sz + 16, 5);
  block(satin, sx - 10, sx + 12, sy - 25, sy - 14, sz - 12, sz + 12, 3);
  block(pit, sx - 7, sx + 9, sy - 25.6, sy - 24, sz - 9, sz + 9, 0.6);

  merge(group);
  return group.children.filter((o): o is T.Mesh => o instanceof T.Mesh).map((m, i) => {
    m.name = `LENDER.ball${i}`;
    // the unit's own millimetres, as the slot machines' chute
    m.geometry.translate(-UNIT.x, -UNIT.y, -UNIT.z);
    return m;
  });
}
