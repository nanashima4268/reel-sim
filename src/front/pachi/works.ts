/**
 * The fittings of machine p1's board: mouths, doors' housings, the covers of the right-hand way, windmills and the
 * great crystal. Where balls touch them comes from the same `Board` as the sums; only what lies before or behind the
 * balls' layer (0 to TUNING.gap) is drawn here on its own.
 */
import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { type Board, TUNING } from '../../engine/pachi/physics.ts';
import { calmCurves, patch } from '../materials.ts';
import { type Parts, parts, polygon, screw, type Stuff } from './frame.ts';
import { glowMap, Ice, iceResin, Strip, type V2 } from './ice.ts';
import { within } from './loft.ts';

const DEEP = TUNING.gap;

/** a lamp behind a cut stone of resin: each face shows another part of the light */
function gem(edge: string, core: string) {
  const mat = new T.MeshPhysicalMaterial({ color: '#0b0a10', roughness: 0.06, specularIntensity: 1 });
  return patch(mat, `gem${edge}`, [['emissivemap_fragment', `
    vec3 n = normalize(vNormal);
    float face = matHash(floor(n.xy * 7.0 + 3.0));
    // the far facets seen through the near one
    vec2 q = vMat.xy * 0.34 - n.xy * 2.0;
    float upper = step(1.0, fract(q.x) + fract(q.y));
    float far = matHash(floor(q) + upper * 31.0);
    float at = saturate(n.z * n.z * (0.3 + 0.35 * face + 0.45 * far));
    totalEmissiveRadiance += mix(${edge}, ${core}, at * at) * (0.25 + 1.1 * at);
  `]]);
}

export function buildMouths(scene: T.Scene, p: Parts, s: Stuff, board: Board, resin: T.Material) {
  const amber = gem('vec3(1.0, 0.13, 0.008)', 'vec3(1.0, 0.6, 0.18)');
  const white = gem('vec3(0.02, 0.2, 0.7)', 'vec3(0.5, 0.85, 1.0)');
  const dark = new T.MeshBasicMaterial({ color: '#050b18' });
  // clear plates: hardly to be seen but for their edges
  const film = new T.MeshPhysicalMaterial({ color: '#8fb6dc', roughness: 0.05, specularIntensity: 1, transparent: true, opacity: 0.09, depthWrite: false });
  const rims: T.BufferGeometry[] = [], films: T.BufferGeometry[] = [];
  /** a clear plate with a thick rounded edge; anticlockwise */
  const plate = (points: V2[], z: number, thick = 2, edge = 1.5) => {
    const ring = polygon(points);
    ring.holes.push(new T.Path(within(points, edge).map(([x, y]) => new T.Vector2(x, y))));
    const g = new T.ExtrudeGeometry(ring, { depth: Math.max(0.1, thick - 0.8), bevelThickness: 0.4, bevelSize: 0.4, bevelOffset: -0.4, bevelSegments: 2 }).translate(0, 0, z + 0.4);
    rims.push(g.deleteAttribute('uv'));
    films.push(new T.ShapeGeometry(polygon(within(points, edge))).translate(0, 0, z + thick * 0.7));
  };
  const bar = (x0: number, y0: number, x1: number, y1: number, w: number, z0: number, z1: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    rims.push(new T.BoxGeometry(len, w, z1 - z0).rotateZ(Math.atan2(y1 - y0, x1 - x0)).translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2).toNonIndexed().deleteAttribute('uv'));
  };
  /** a post of the clear plate on the board, with its screw */
  const post = (x: number, y: number, z: number, r = 3.4) => {
    const g = new T.CylinderGeometry(r, r + 0.6, z, 24, 1, true).rotateX(Math.PI / 2).translate(x, y, z / 2);
    rims.push(g.toNonIndexed().deleteAttribute('uv'));
    screw(p, s, x, y, z, r * 0.68);
  };
  /** a cut stone with a flat top */
  const stone = (mat: T.Material, points: V2[], z: number, high: number, cut: number) =>
    p.add(mat, new T.ExtrudeGeometry(polygon(points), { depth: 0.01, bevelThickness: high, bevelSize: cut, bevelOffset: -cut, bevelSegments: 1 }), 0, 0, z);

  for (const m of board.mouths) {
    const mid = (m.x0 + m.x1) / 2, half = (m.x1 - m.x0) / 2;
    if (m.id === 'out') {
      p.box(dark, m.x0, m.x1, m.y - 6, m.y + 5, 0.2, 0.8, 0.2);
      p.box(s.chrome, m.x0 - 2, m.x1 + 2, m.y + 5, m.y + 6.4, 0.2, 2, 0.5);
      continue;
    }
    if (m.id === 'gate') {
      // the balls only pass: a frame like a door, a lamp behind
      for (const [a, b] of [[m.x0 - 3.4, m.x0], [m.x1, m.x1 + 3.4]]) p.box(s.chrome, a, b, m.y - 9, m.y + 9, 0, DEEP - 1, 1);
      plate([[m.x0 - 4, m.y + 6], [m.x0 - 4, m.y - 10], [m.x1 + 4, m.y - 10], [m.x1 + 4, m.y + 6], [m.x1, m.y + 11], [m.x0, m.y + 11]], DEEP - 1.4, 1.8);
      stone(white, [[mid - 6, m.y], [mid, m.y - 7], [mid + 6, m.y], [mid, m.y + 7]], 0.1, 1.6, 3);
      continue;
    }
    if (m.id === 'heso' || m.id === 'side') {
      const big = m.id === 'heso';
      const k = big ? 1 : 0.76;
      const deep = big ? 17 : 13;
      p.box(dark, m.x0, m.x1, m.y - deep + 3, m.y + 1, 0.2, 1, 0.2);
      // a bow behind it, screwed to the board at both sides
      const w = half + 13 * k;
      plate([[mid - w - 4, m.y - 9], [mid - w + 1, m.y - 15], [mid - half, m.y - 13], [mid + half, m.y - 13], [mid + w - 1, m.y - 15], [mid + w + 4, m.y - 9], [mid + w, m.y - 3], [mid + half + 2, m.y + 1], [mid - half - 2, m.y + 1], [mid - w, m.y - 3]], 0.2, 2.4, 1.2);
      for (const side of [-1, 1]) screw(p, s, mid + side * w, m.y - 9, 2, 2.5 * k + 0.4);
      // the cup's front: a shield of clear resin with a cut stone in it
      const top = m.y - 3.5, low = top - 27 * k;
      const shield = (grow: number): V2[] => [[mid - half - 2.6 - grow, top + grow], [mid - half - 1.4 - grow, top - 12 * k], [mid - 5 * k, low - grow], [mid + 5 * k, low - grow], [mid + half + 1.4 + grow, top - 12 * k], [mid + half + 2.6 + grow, top + grow]];
      plate(shield(0), DEEP - 4, 4, 2.2);
      const inset = within(shield(0), 3);
      stone(big ? amber : white, inset, DEEP - 3.6, 2.2, 3.4 * k);
      // its sides, back to the board
      for (const side of [-1, 1]) bar(mid + side * (half + 1.2), top - 11 * k, mid + side * 5 * k, low + 0.6, 1.2, 0.3, DEEP - 4);
      bar(mid - 5 * k, low + 0.6, mid + 5 * k, low + 0.6, 1.2, 0.3, DEEP - 4);
      continue;
    }

    // a door that slides away: under it a dark mouth, a lit front with its name plate, blocks with screws at the ends
    const door = board.walls.find((w) => w.door === m.door)!;
    const tilt = (door.y1 - door.y0) / (door.x1 - door.x0);
    const at = (x: number) => door.y0 + (x - door.x0) * tilt;
    const [l, r] = [Math.min(door.x0, door.x1) - 5, Math.max(door.x0, door.x1) + 5];
    const run = (dy0: number, dy1: number, a = l, b = r): V2[] => [[a, at(a) + dy0], [b, at(b) + dy0], [b, at(b) + dy1], [a, at(a) + dy1]];
    const tall = m.id === 'den' ? 15 : 22;
    p.slab(dark, polygon(run(-9, 0, l + 4, r - 4)), 0.1, 0.9, 0.2);
    p.slab(s.gloss, polygon(run(-tall + 1, -7.6)), 0.2, 9, 0.8);
    plate(run(-tall, -3.4), DEEP - 4.4, 4.2, 2);
    // the lip the open door leaves
    bar(l, at(l) - 4.2, r, at(r) - 4.2, 1.4, 0.4, DEEP - 0.6);
    const n = Math.max(2, Math.round((r - l - 14) / 11));
    for (let i = 0; i < n; i++) {
      const x = l + 9 + ((i + 0.5) / n) * (r - l - 18), h = (tall - 11) / 2, w = (r - l - 18) / n / 2 - 0.8;
      const y = at(x) - 7.6 - h - 0.4;
      stone(amber, [[x - w, y - w * tilt], [x - w * 0.5, y - h], [x + w * 0.5, y - h], [x + w, y + w * tilt], [x + w * 0.5, y + h], [x - w * 0.5, y + h]], 9, 2.6, Math.min(w, h) * 0.6);
    }
    for (const x of [l + 4, r - 4]) post(x, at(x) - tall / 2 - 3.4, DEEP - 1, 2.8);
  }

  // --- the right-hand way: covers before the balls, so that nobody reaches in
  plate([[154, 78], [154, -4], [168, -12], [206, -1], [211, 6], [211, 34], [196, 55], [203, 80], [194, 92], [166, 92]], DEEP - 1.4, 2.2, 1.6);
  for (const [x, y] of [[161, 80], [161, 2], [205, 24], [196, 82]]) post(x, y, DEEP + 0.4, 3);
  plate([[132, -46], [168, -33], [207, -19], [210, -37], [186, -45], [128, -64]], DEEP - 1.4, 2.2, 1.6);
  for (const [x, y] of [[139, -48], [203, -26]]) post(x, y, DEEP + 0.4, 2.6);
  // ribs along the way
  for (const [a, b, c, d] of [[158, 70, 158, 12], [207, 30, 207, 12], [146, -46, 200, -27]]) bar(a, b, c, d, 1, DEEP + 0.6, DEEP + 1.8);

  const rim = new T.Mesh(mergeGeometries(rims.map((g) => (g.index ? g.toNonIndexed() : g))), resin);
  rim.name = 'WORKS.rims';
  rim.renderOrder = 3;
  const sheet = new T.Mesh(mergeGeometries(films.map((g) => (g.deleteAttribute('uv'), g.index ? g.toNonIndexed() : g))), film);
  sheet.name = 'WORKS.films';
  sheet.renderOrder = 4;
  scene.add(rim, sheet);

  // where hardly a ball comes, right below the big mouth: ice before the balls' layer
  const rect = new T.Vector4(90, -170, 130, 130);
  const strip = new Strip(16);
  strip.set((u, c) => c.setRGB(0.04, 0.3 + 0.2 * u, 0.8));
  const grey = new T.DataTexture(new Uint8Array([120, 146, 180, 255]), 1, 1);
  grey.colorSpace = T.SRGBColorSpace;
  grey.needsUpdate = true;
  const ice = new Ice(5519);
  const upper: V2[] = [[202, -64], [192, -74], [176, -80], [160, -86], [144, -92], [128, -98], [114, -103]];
  const lower: V2[] = [[203, -78], [194, -98], [181, -116], [166, -128], [150, -132], [132, -124], [112, -109]];
  ice.crust(upper, lower.map(([x, y], i): V2 => [x, y + (i % 2 ? -7 : 5)]), 2, (_x, _y, across, random) => (across === 1 ? DEEP + 0.5 : across === 0 ? DEEP + 1.5 : DEEP + 2 + 4 * random()), DEEP - 1);
  const shore = new T.Mesh(ice.geometry(), iceResin({ under: grey, glow: glowMap(rect, [[[200, -80], [170, -104], [120, -106]]], 11, 2, 14), strip: strip.map, rect, z: 0 }));
  shore.name = 'WORKS.ice';
  scene.add(shore);
}

/** the windmills: petals of clear resin, thicker and bent at their ends, on a brass nail */
export function buildWheels(scene: T.Scene, board: Board) {
  const petal = calmCurves(new T.MeshPhysicalMaterial({ color: '#3a7cc4', roughness: 0.08, specularIntensity: 1, emissive: '#1a5fb4', emissiveIntensity: 0.3 }));
  const brass = calmCurves(new T.MeshStandardMaterial({ color: '#e2b85c', metalness: 1, roughness: 0.17 }));
  const steel = calmCurves(new T.MeshStandardMaterial({ color: '#d6dbe3', metalness: 1, roughness: 0.16 }));
  const disc = calmCurves(new T.MeshPhysicalMaterial({ color: '#cfe6ff', roughness: 0.06, transparent: true, opacity: 0.3, depthWrite: false }));
  return board.wheels.map((w, i) => {
    const g = new T.Group();
    g.name = `WHEEL.${i}`;
    g.position.set(w.x, w.y, 0);
    const vane: T.BufferGeometry[] = [];
    for (let k = 0; k < w.vanes; k++) {
      const shape = new T.Shape();
      const r = w.tip;
      shape.moveTo(1.5, -1).bezierCurveTo(r * 0.45, -1.1, r * 0.6, 0.6, r * 0.8, 0.3).bezierCurveTo(r * 0.97, 0, r * 1.02, 1.6, r * 0.96, 2.4);
      shape.bezierCurveTo(r * 0.8, 3.4, r * 0.5, 2.4, 1.5, 1);
      const v = new T.ExtrudeGeometry(shape, { depth: 9.4, bevelThickness: 0.8, bevelSize: 0.5, bevelOffset: -0.5, bevelSegments: 2, curveSegments: 8 });
      v.rotateZ((k * Math.PI * 2) / w.vanes);
      vane.push(v.translate(0, 0, 4));
    }
    g.add(new T.Mesh(mergeGeometries(vane), petal));
    const hub = parts(g, 'HUB');
    hub.turn(steel, [[w.hub, 2.6], [w.hub, 12.8], [w.hub - 0.8, 13.4], [2, 13.8], [0, 13.8]], 0, 0, 0, 28);
    // the disc before it, which the balls pass behind
    hub.turn(disc, [[w.r, 14], [w.r, 14.8], [w.r - 0.6, 15.2], [w.r - 1.8, 15.2], [w.r - 2.2, 14.8], [2, 14.8]], 0, 0, 0, 48);
    // the nail it turns on
    hub.turn(brass, [[1, 15], [1, 17], [2.3, 17.2], [2.2, 17.9], [1.4, 18.5], [0, 18.8]], 0, 0, 0, 20);
    hub.mount();
    scene.add(g);
    return g;
  });
}

/** the outline of an arm of the crystal from its root to its tip: share of the length, share of the width */
const LEAF: V2[] = [[0, 0.24], [0.24, 0.62], [0.36, 0.46], [0.6, 1], [1, 0]];

/**
 * The great crystal over the window, a snowflake of cut arms split down its middle; a lamp in its heart shines out along
 * the arms. It hangs on two pairs of rods, on which its halves will part (with the big hits, stage 5).
 */
export function buildCrystal(scene: T.Scene, p: Parts, s: Stuff) {
  const Y = 151;
  // angle, length, half width; the upright arms belong half to each side
  const arms: [number, number, number][] = [[90, 20, 9], [24, 48, 12], [-9, 84, 15], [-42, 45, 13], [-90, 34, 12]];
  const spine: V2[][] = arms.flatMap(([deg, len]) => [1, -1].map((k): V2[] => {
    const a = (deg * Math.PI) / 180;
    return [[0, Y], [k * 0.5 * len * Math.cos(a), Y + 0.5 * len * Math.sin(a)]];
  }));
  const heart = new T.Vector4(-96, 78, 192, 104);
  const ember = new Strip(8);
  ember.set((at, c) => c.setRGB(1.0, 0.3, 0.03).multiplyScalar(3.4 * (1.05 - at)));
  const grey = new T.DataTexture(new Uint8Array([150, 170, 192, 255]), 1, 1);
  grey.colorSpace = T.SRGBColorSpace;
  grey.needsUpdate = true;
  const mat = iceResin({ under: grey, glow: glowMap(heart, spine, 400, 0.5, 2), strip: ember.map, rect: heart, z: -3, cold: new T.Color(0.2, 0.46, 0.8), stray: 5 });
  const crystal = new T.Group();
  crystal.name = 'CRYSTAL';
  for (const k of [1, -1]) {
    const ice = new Ice(k > 0 ? 3301 : 6607);
    for (const [deg, len, wide] of arms) {
      const a = (deg * Math.PI) / 180;
      const [ux, uy] = [Math.cos(a), Math.sin(a)];
      const upright = Math.abs(deg) === 90;
      const point = (t: number, w: number, z: number): [number, number, number] => [len * t * ux - w * uy, Y + len * t * uy + w * ux, z];
      const ridge = LEAF.map(([t], i) => point(t, i && i < LEAF.length - 1 ? (upright ? 0 : (ice.random() - 0.5) * 2) : 0, 15 - 8 * t + (i % 2 ? 1.6 : 0)));
      for (const side of upright ? [deg > 0 ? -1 : 1] : [1, -1]) {
        const edge = LEAF.map(([t, w]) => point(t, side * w * wide, 4.5 - 2 * t));
        const fold = LEAF.map(([t, w], i) => point(t - 0.03, side * w * wide * (0.45 + 0.15 * ice.random()), 10.5 - 5 * t + (i % 2 ? 1.5 : -0.5)));
        const face = (a0: typeof edge[0], b0: typeof edge[0], c0: typeof edge[0]) => (side > 0 ? ice.tri(a0, b0, c0) : ice.tri(a0, c0, b0));
        for (let i = 0; i + 1 < LEAF.length; i++) {
          for (const [lo, hi] of [[ridge, fold], [fold, edge]]) (face(lo[i], lo[i + 1], hi[i + 1]), face(lo[i], hi[i + 1], hi[i]));
          const down = (q: typeof edge[0]): typeof edge[0] => [q[0], q[1], -2];
          face(edge[i], edge[i + 1], down(edge[i + 1]));
          face(edge[i], down(edge[i + 1]), down(edge[i]));
        }
      }
    }
    // half of the stone in the middle
    const rim = [90, 40, 0, -40, -90].map((d): [number, number, number] => [9.5 * Math.cos((d * Math.PI) / 180), Y + 11 * Math.sin((d * Math.PI) / 180), 13]);
    const table = rim.map(([x, y]): [number, number, number] => [x * 0.5, Y + (y - Y) * 0.5, 19]);
    for (let i = 0; i < 4; i++) {
      ice.tri(table[i], rim[i + 1], rim[i]);
      ice.tri(table[i], table[i + 1], rim[i + 1]);
      ice.tri([0, Y, 19.4], table[i + 1], table[i], [0, 0, 1]);
      ice.tri(rim[i], rim[i + 1], [0, Y, 2]);
    }
    const half = new T.Mesh(ice.geometry(k < 0), mat);
    half.name = `CRYSTAL.${k}`;
    crystal.add(half);
  }
  scene.add(crystal);

  // rods, the carriages the halves hang on, and the blocks that hold the rods
  for (const k of [-1, 1]) {
    for (const y of [Y - 6, Y + 6]) p.add(s.chrome, new T.CylinderGeometry(1.8, 1.8, 92, 16).rotateZ(Math.PI / 2), k * 72, y, -9);
    const x = k * 70;
    p.box(s.chrome, x - 9, x + 9, Y - 11, Y + 11, -13, -4.6, 1.4);
    for (const y of [Y - 7, Y + 7]) screw(p, s, x, y, -4.8, 2);
    p.box(s.black, k * 108 - 5, k * 108 + 5, 131, 155, -14, -3, 1.4);
  }
  return { crystal, ember };
}
