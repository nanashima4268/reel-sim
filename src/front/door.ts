import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roundedRect } from './scene.ts';
import type { Chassis } from './chassis.ts';

export type Finish = Record<'chrome' | 'graphite' | 'black' | 'brass' | 'frame' | 'lens' | 'gloss' | 'board', T.Material>;

/**
 * An extrusion shades each facet flat, so a rounded edge mirrors the room in steps. Real plated and
 * moulded edges sweep one highlight across the round (docs/research/graphics-fidelity.md): share the
 * normals across folds gentler than 40 degrees, keep the square corners sharp.
 */
export function rounded<G extends T.BufferGeometry>(geometry: G): G {
  const flat = geometry.index ? null : (geometry.getAttribute('normal')?.array.slice() as Float32Array | undefined);
  const result = toCreasedNormals(geometry, (40 * Math.PI) / 180) as G;
  // An extrusion's caps (group 0) stay flat: their long fan triangles would otherwise
  // carry the bevel's normals across the whole face in streaks.
  const caps = result.groups.find((g) => g.materialIndex === 0);
  if (flat && caps && result.getAttribute('normal').array.length === flat.length) {
    const normal = result.getAttribute('normal');
    (normal.array as Float32Array).set(flat.subarray(caps.start * 3, (caps.start + caps.count) * 3), caps.start * 3);
    normal.needsUpdate = true;
  }
  return result;
}

// Section normal to the z axis. Rounded corners on both the outline and the lip.
export function casting(path: T.Shape, depth: number, radius: number, mat: T.Material, curveSegments = 12, bevelSegments = 3) {
  return new T.Mesh(
    rounded(new T.ExtrudeGeometry(path, {
      depth,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments,
      curveSegments,
    })),
    mat,
  );
}

/** Batch the stationary castings by finish, leaving moving and luminous parts separate. */
export function castings(finish: Finish) {
  const batches = new Map<T.Material, T.BufferGeometry[]>();
  const add = (g: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) => {
    if (!batches.has(mat)) batches.set(mat, []);
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    batches.get(mat)!.push(g.index ? g.toNonIndexed() : g);
  };
  const box = (mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 2) =>
    add(new RoundedBoxGeometry(w, h, d, 2, r), mat, x, y, z);
  const mount = (scene: T.Scene) => {
    for (const [mat, parts] of batches) {
      const mesh = new T.Mesh(mergeGeometries(parts), mat);
      mesh.name = 'DOOR.' + Object.keys(finish).find((k) => finish[k as keyof Finish] === mat);
      scene.add(mesh);
      parts.forEach((g) => g.dispose());
    }
  };
  return { add, box, mount };
}
type Castings = ReturnType<typeof castings>;

/** The box behind the door: back, side walls with their carry cups, door return and hinges. */
export function shell({ add, box }: Castings, { chrome, graphite, black, frame, board }: Finish, chassis: Chassis) {
  const { top, bottom, rear, skin } = chassis;
  const mid = (top + bottom) / 2,
    h = top - bottom;
  const front = -47,
    back = rear + skin;
  box(board, 458, h, skin, 0, mid, rear + skin / 2, 3);
  for (const sign of [-1, 1]) {
    const side = new T.Shape();
    const span = front - back;
    roundedRect(side, -span / 2 + 1, -h / 2 + 1, span - 2, h - 2, 3);
    const handle = new T.Path();
    roundedRect(handle, -49, 60, 98, 29, 10);
    side.holes.push(handle);
    const wall = rounded(new T.ExtrudeGeometry(side, { depth: 14, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 }));
    wall.rotateY((sign * Math.PI) / 2);
    add(wall, board, sign * 214, mid, (front + back) / 2);
    box(black, 5, 39, 108, sign * 211, mid + 74, (front + back) / 2);
    box(black, 8, 7, 89, sign * 220, mid + 85, (front + back) / 2);
    box(board, 426, 16, front - back, 0, mid + sign * (h / 2 - 8), (front + back) / 2);
    box(black, 22, h - 4, 7, sign * 219, mid, front + 3);
    box(frame, 19, h - 10, 36, sign * 222, mid, -22, 4);
    // Rolled edge around the recessed carry cup.
    const lip = new T.Shape();
    roundedRect(lip,-54,-19,108,38,13);
    const throat = new T.Path();
    roundedRect(throat,-49,-14.5,98,29,10);
    lip.holes.push(throat);
    const bezel = casting(lip,1,0.6,black,4).geometry;
    bezel.rotateY(sign*Math.PI/2);
    add(bezel,black,sign*229,mid+74.5,(front+back)/2);
    // Recessed joint and folded edge of the rear cover.
    box(black,3,h-8,4,sign*229,mid,back,1);
    box(graphite,3,h-12,6,sign*230,mid,front-6,1);
    // A folded door return, hinge barrels on the left stile only.
    if (sign < 0)
      for (const y of chassis.hinges) {
        add(new T.CylinderGeometry(5, 5, 62, 16), graphite, -231, y, -43);
        for (const dy of [-23, 23]) add(new T.CylinderGeometry(5.4, 5.4, 3, 16), chrome, -231, y + dy, -43);
      }
  }
}
