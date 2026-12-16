import type { CabinetLights } from './cabinet-lights.ts';
import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { roundedRect } from './scene.ts';
import { moulding } from './fittings.ts';
import type { Chassis } from './chassis.ts';

const WIDTH = 475;

export type Finish = Record<'chrome' | 'graphite' | 'black' | 'brass' | 'frame' | 'lens', T.Material>;

// Section normal to the z axis. Rounded corners on both the outline and the lip.
export function casting(path: T.Shape, depth: number, radius: number, mat: T.Material, curveSegments = 12) {
  return new T.Mesh(
    new T.ExtrudeGeometry(path, {
      depth,
      bevelThickness: radius,
      bevelSize: radius,
      bevelSegments: 3,
      curveSegments,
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
    // Project the outside ring to the edges of a rectangular light guide.
    const scale = r / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    // Corrugate the intermediate ridge so adjacent facets reflect different
    // parts of the room, even with no LED current.
    const ridge = r === 0.56 ? (i % 2 ? -0.85 : 0.45) : 0;
    points.push(Math.cos(a) * scale, Math.sin(a) * scale, z + ridge);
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
    vertex(i, 0.14, 4.2, 1.35);
    vertex(i + 1, 0.56, 3, 0.6);
    vertex(i + 1, 0.14, 4.2, 1.35);
    vertex(i, 0.14, 4.2, 1.35);
    vertex(i, 0.14, 4.2, 1.35);
    vertex(i + 1, 0.14, 4.2, 1.35);
    vertex(0, 0, 4.6, 3);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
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
export function shell({ add, box }: Castings, { chrome, graphite, black, frame }: Finish, chassis: Chassis) {
  const { top, bottom, rear, skin } = chassis;
  const mid = (top + bottom) / 2,
    h = top - bottom;
  const front = -47,
    back = rear + skin;
  box(graphite, 458, h, skin, 0, mid, rear + skin / 2, 3);
  for (const sign of [-1, 1]) {
    const side = new T.Shape();
    const span = front - back;
    roundedRect(side, -span / 2 + 1, -h / 2 + 1, span - 2, h - 2, 3);
    const handle = new T.Path();
    roundedRect(handle, -49, 60, 98, 29, 10);
    side.holes.push(handle);
    const wall = new T.ExtrudeGeometry(side, { depth: 14, bevelSize: 1, bevelThickness: 1, bevelSegments: 2 });
    wall.rotateY((sign * Math.PI) / 2);
    add(wall, graphite, sign * 214, mid, (front + back) / 2);
    box(black, 5, 39, 108, sign * 211, mid + 74, (front + back) / 2);
    box(black, 8, 7, 89, sign * 220, mid + 85, (front + back) / 2);
    box(graphite, 426, 16, front - back, 0, mid + sign * (h / 2 - 8), (front + back) / 2);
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

export function makeDoor(scene: T.Scene, finish: Finish, lcd: boolean, chassis: Chassis) {
  const { chrome, graphite, black, brass, frame, lens } = finish;
  const { top, stations } = chassis;
  const batch = castings(finish);
  const { add, box } = batch;
  shell(batch, finish, chassis);
  for (const sign of [-1, 1]) {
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
      ], stations),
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
      ], stations),
      chrome,
    );
    add(
      moulding(sign, [
        [0.24, -5],
        [0.28, -2],
        [0.31, -2],
        [0.33, -6],
      ], stations),
      brass,
    );
    add(
      moulding(sign, [
        [0.83, -9],
        [0.87, -4],
        [0.94, -6],
        [1, -20],
        [0.93, -15],
      ], stations),
      chrome,
    );
  }
  box(black, 362, chassis.apron[0], 24, 0, chassis.apron[1], -6);
  box(frame, WIDTH - 8, 32, 102, 0, top - 16, 2, 11);
  box(chrome, 424, 4, 20, 0, top - 29, 41);
  box(black, 413, 22, 9, 0, top - 16, 52, 4);
  // Two perforated speaker masks framing the central pilot light.
  for (const s of [-1, 1]) {
    box(frame, 109, 41, 42, s * 164, top - 22, 54, 9);
    box(chrome, 101, 34, 12, s * 164, top - 22, 73, 5);
    box(black, 97, 30, 9, s * 164, top - 22, 77, 4);
    for (let i = 0; i < 11; i++) {
      const fin = new RoundedBoxGeometry(4, 26, 7, 1, 1.5);
      fin.rotateZ(s * 0.28);
      add(fin, graphite, s * (124 + i * 8), top - 22, 83);
    }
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
    for (const [bank, [y, z, n, pitch]] of chassis.banks.entries()) {
      const height = n * pitch + 10;
      const x = s * 206;
      const w = lcd && bank === 1 ? 22 : lcd ? 34 : 30;
      box(chrome, w + 10, height, 18, x, y, z - 11, 7);
      box(black, w + 6, height - 4, 11, x, y, z - 4, 5);
      box(lens, w + 4, height - 5, 12, x, y, z + 4, 5);
      for (let i = 0; i < n; i++) {
        const cy = y + (i - (n - 1) / 2) * pitch;
        if (i) add(new T.BoxGeometry(w,0.8,5),black,x,cy-pitch/2,z+4);
        cell(x, cy, z + 2, w / 2, pitch / 2);
        for (const edge of [-1, 1]) {
          const rib = new RoundedBoxGeometry(w * 0.59, 1.25, 2, 1, 0.55);
          rib.rotateZ(edge * (lcd ? 0.58 : 0.36));
          add(rib, i % 3 === 0 ? brass : chrome, x + (edge * w) / 4, cy, z + 7);
        }
      }
    }
    for (let i = 0; i < 9; i++) cell(s * (6 + i * 11), top - 16, 57, 5.5, 9);
    box(lens, 101, 21, 7, s * 51, top - 16, 61, 3);
  }
  batch.mount(scene);
  // Instance and vertex colours carry LED power and extraction efficiency.
  // Keep the silver reflector visible even at zero current.
  const reflector = new T.MeshStandardMaterial({
    vertexColors:true, color:0x505561, roughness:0.25, metalness:0.78, envMapIntensity:0.52,
  });
  reflector.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 vCell;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n vCell = position.xy;',
    );
    shader.fragmentShader = 'varying vec2 vCell;\n' + shader.fragmentShader.replace('#include <color_fragment>', `
      vec3 power = vColor.rgb;
      float wall = max(abs(vCell.x),abs(vCell.y));
      float aperture = 1.0 - smoothstep(0.77,1.0,wall);
      float radius2 = dot(vCell,vCell);
      float die = exp(-radius2*57.0);
      float scatter = exp(-radius2*3.7);
      float peak = max(power.r,max(power.g,power.b));
      totalEmissiveRadiance += power * (0.32 + 0.38*aperture + 0.72*scatter + 1.6*die)
                             / (1.0 + 0.34*peak);
    `).replace('#include <opaque_fragment>', `
      outgoingLight *= 0.46 + 0.54*aperture;
      #include <opaque_fragment>
    `);
  };
  const lamps = new T.InstancedMesh(
    prism(lcd ? 8 : 16),
    reflector,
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
      opacity: 0.24,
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
  return (t: number, lights: CabinetLights, calm: boolean) => {
    const count = cells.length / 2;
    for (let i = 0; i < count; i++) {
      lights.cell(color,t,i/(count-1),calm);
      lamps.setColorAt(i, color);
      lamps.setColorAt(count + i, color);
    }
    lamps.instanceColor!.needsUpdate = true;
  };
}
