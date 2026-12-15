import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { moulding } from './fittings.ts';

export const envelope = { width: 475, top: 424, bottom: -386, rear: -285, skin: 18 };

type Finish = Record<'chrome' | 'graphite' | 'black' | 'brass' | 'frame' | 'lens', T.Material>;

// Section normal to the z axis. Rounded corners on both the outline and the lip.
export function casting(path: T.Shape, depth: number, radius: number, mat: T.Material) {
  return new T.Mesh(
    new T.ExtrudeGeometry(path, {
      depth,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments: 3,
      curveSegments: 12,
    }),
    mat,
  );
}

// Real facets rather than a printed highlight. Each tier scatters a different
// fraction of the light from the die at the centre of the reflector.
function prism(sides: number) {
  const points: number[] = [],
    colors: number[] = [];
  const vertex = (i: number, r: number, z: number, energy: number) => {
    const a = (i * 2 * Math.PI) / sides;
    points.push(Math.cos(a) * r, Math.sin(a) * r, z);
    colors.push(energy, energy, energy);
  };
  for (let i = 0; i < sides; i++) {
    const e = [0.38, 1, 0.62, 0.23][i % 4];
    vertex(i, 1, 0, e);
    vertex(i + 1, 1, 0, 0.13);
    vertex(i, 0.56, 3, e * 1.6);
    vertex(i + 1, 1, 0, 0.18);
    vertex(i + 1, 0.56, 3, e);
    vertex(i, 0.56, 3, 0.36);
    vertex(i, 0.56, 3, e);
    vertex(i + 1, 0.56, 3, 0.6);
    vertex(0, 0, 5, 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  return g;
}

export function makeDoor(scene: T.Scene, finish: Finish, lcd: boolean) {
  const { chrome, graphite, black, brass, frame, lens } = finish;
  const { top, bottom, rear, skin, width } = envelope;
  // Batch the stationary castings by finish, leaving moving and luminous parts separate.
  const batches = new Map<T.Material, T.BufferGeometry[]>();
  function add(g: T.BufferGeometry, mat: T.Material, x = 0, y = 0, z = 0) {
    if (!batches.has(mat)) batches.set(mat, []);
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    batches.get(mat)!.push(g.index ? g.toNonIndexed() : g);
  }
  const box = (mat: T.Material, w: number, h: number, d: number, x: number, y: number, z: number, r = 2) =>
    add(new RoundedBoxGeometry(w, h, d, 2, r), mat, x, y, z);
  const mid = (top + bottom) / 2,
    h = top - bottom;
  const front = -47,
    back = rear + skin;
  box(graphite, 458, h, skin, 0, mid, rear + skin / 2, 3);
  for (const sign of [-1, 1]) {
    box(graphite, 16, h, front - back, sign * 221, mid, (front + back) / 2, 3);
    box(graphite, 426, 16, front - back, 0, mid + sign * (h / 2 - 8), (front + back) / 2);
    box(black, 22, h - 4, 7, sign * 219, mid, front + 3);
    box(frame, 19, h - 10, 36, sign * 222, mid, -22, 4);
    // A folded door return, hinge barrels on the left stile only.
    if (sign < 0)
      for (const y of [-278, 44, 315]) {
        add(new T.CylinderGeometry(5, 5, 62, 16), graphite, -231, y, -43);
        for (const dy of [-23, 23]) add(new T.CylinderGeometry(5.4, 5.4, 3, 16), chrome, -231, y + dy, -43);
      }
    add(
      moulding(sign, [
        [0, -51],
        [0, -16],
        [0.09, -6],
        [0.24, -3],
        [0.4, -7],
        [0.82, -8],
        [0.96, -12],
        [1, -20],
        [1, -66],
        [0, -66],
      ]),
      frame,
    );
    add(
      moulding(sign, [
        [0.025, -14],
        [0.09, -3],
        [0.15, 0],
        [0.23, -2],
        [0.29, -6],
        [0.14, -12],
      ]),
      chrome,
    );
    add(
      moulding(sign, [
        [0.24, -5],
        [0.28, -2],
        [0.31, -2],
        [0.33, -6],
      ]),
      brass,
    );
    add(
      moulding(sign, [
        [0.83, -9],
        [0.87, -4],
        [0.94, -6],
        [1, -20],
        [0.93, -15],
      ]),
      chrome,
    );
  }
  box(black, 362, 155, 24, 0, -259, -6);
  box(frame, width - 8, 32, 102, 0, top - 16, 2, 11);
  box(chrome, 424, 4, 20, 0, 395, 41);
  box(black, 413, 22, 9, 0, 408, 52, 4);
  // Two perforated speaker masks framing the central pilot light.
  for (const s of [-1, 1]) {
    box(graphite, 94, 18, 4, s * 152, 408, 57);
    for (let i = 0; i < 21; i++) box(black, 2.8, 14, 2, s * (112 + i * 4), 408, 59, 1);
  }
  const cells: T.Matrix4[] = [];
  const cell = (x: number, y: number, z: number, w: number, h: number, angle = 0) => {
    cells.push(
      new T.Matrix4()
        .makeRotationZ(angle)
        .scale(new T.Vector3(w, h, 1))
        .setPosition(x, y, z),
    );
  };
  for (const s of [-1, 1]) {
    for (const [y, z, n, pitch] of [
      [-267, 36, 4, 22],
      [0, 43, 8, 24],
      [251, 57, 10, 25],
    ]) {
      const height = n * pitch + 10;
      const x = s * 206;
      box(chrome, 45, height, 18, x, y, z - 11, 8);
      box(black, 40, height - 5, 11, x, y, z - 4, 5);
      for (const edge of [-1, 1]) {
        box(chrome, 2.4, height - 14, 7, x + edge * 18.5, y, z + 3, 1);
      }
      box(lens, 39, height - 6, 11, x, y, z + 4, 5);
      for (let i = 0; i < n; i++) {
        const cy = y + (i - (n - 1) / 2) * pitch;
        const bias = (i % 2 === 0 ? 1 : -1) * s;
        const ring = new T.TorusGeometry(1, 0.085, 6, lcd ? 8 : 16);
        ring.scale(15.6, pitch * 0.44, 22).rotateZ(bias * 0.14);
        add(ring, chrome, x + bias, cy, z + 3);
        cell(x + bias, cy, z + 3, 14.8, pitch * 0.42, bias * 0.14);
        if (i % 2 && i < n - 1) box(brass, 36, 1.5, 3, x, cy + pitch / 2, z + 7, 0.6);
      }
    }
    for (let i = 0; i < 9; i++) cell(s * (6 + i * 11), 408, 57, 5.5, 9);
    box(lens, 101, 21, 7, s * 51, 408, 61, 3);
  }
  for (const [mat, parts] of batches) {
    const mesh = new T.Mesh(mergeGeometries(parts), mat);
    mesh.name = 'DOOR.' + Object.keys(finish).find((k) => finish[k as keyof Finish] === mat);
    scene.add(mesh);
    parts.forEach((g) => g.dispose());
  }
  const lamps = new T.InstancedMesh(
    prism(lcd ? 8 : 16),
    new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    cells.length,
  );
  lamps.name = 'DOOR.prisms';
  cells.forEach((matrix, i) => lamps.setMatrixAt(i, matrix));
  scene.add(lamps);
  // Additive falloff on the cover, shared across the cells in a single draw.
  const spot = document.createElement('canvas');
  spot.width = spot.height = 64;
  const ctx = spot.getContext('2d')!;
  const falloff = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  falloff.addColorStop(0, '#fff');
  falloff.addColorStop(0.2, '#ffffff8c');
  falloff.addColorStop(0.55, '#ffffff25');
  falloff.addColorStop(1, '#ffffff00');
  ctx.fillStyle = falloff;
  ctx.fillRect(0, 0, 64, 64);
  const spill = new T.InstancedMesh(
    new T.PlaneGeometry(2.55, 3.1),
    new T.MeshBasicMaterial({
      map: new T.CanvasTexture(spot),
      transparent: true,
      blending: T.AdditiveBlending,
      opacity: 0.55,
      depthWrite: false,
      toneMapped: false,
    }),
    cells.length,
  );
  spill.name = 'DOOR.spill';
  spill.renderOrder = 2;
  cells.forEach((m, i) => spill.setMatrixAt(i, m.clone().premultiply(new T.Matrix4().makeTranslation(0, 0, 7))));
  spill.instanceColor = lamps.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cells.length * 3), 3);
  scene.add(spill);
  const color = new T.Color();
  return (t: number, tint: T.Color) => {
    const count = cells.length / 2;
    for (let i = 0; i < count; i++) {
      const wave = Math.max(0, Math.cos(2 * Math.PI * (t / 1650 - i / count))) ** 8;
      color
        .copy(tint)
        .multiplyScalar(0.44 + 1.25 * wave)
        .addScalar(0.018 + 0.23 * wave);
      lamps.setColorAt(i, color);
      lamps.setColorAt(count + i, color);
    }
    lamps.instanceColor!.needsUpdate = true;
  };
}
