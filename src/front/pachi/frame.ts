import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { rounded } from '../door.ts';
import { sheet } from '../door-crystal.ts';
import { legend } from '../fittings.ts';
import { board, calmCurves, flakePaint, glossBlack, grainBlack, patch, plating } from '../materials.ts';
import { roundedRect } from '../scene.ts';
import { FRAME as F } from './chassis.ts';
import { type Behind, dice, glowMap, Ice, iceResin, Strip, type V2 } from './ice.ts';
import { TITLE } from './title.ts';

export type Stuff = ReturnType<typeof stuff>;
/** what the frame is made of (materials.ts), and the two things only it has: frosted resin and brushed letters */
export function stuff() {
  const silver = flakePaint();
  silver.color.set('#8d97a4');
  silver.metalness = 0.62;
  silver.roughness = 0.36;
  const navy = flakePaint();
  navy.color.set('#021a3c');
  navy.metalness = 0.12;
  navy.roughness = 0.35;
  const frosted = milky();
  return { silver, navy, frosted, chrome: plating(), black: grainBlack(), gloss: glossBlack(), box: board() };
}

/** frosted clear resin: light goes into it at one side and comes out at another, so its edges are bright and its body is deep */
function milky() {
  const mat = new T.MeshPhysicalMaterial({ color: '#33455a', roughness: 0.24, specularIntensity: 0.8 });
  patch(mat, 'milky', [['emissivemap_fragment', `
    float facing = saturate(dot(normalize(vNormal), normalize(vViewPosition)));
    float rim = pow(1.0 - facing, 1.6);
    float cloud = 0.5 + 0.2 * (matNoise(vMat.xy * 0.02) - 0.5) + 0.12 * (matNoise(vMat.xy * 2.1) - 0.5) * (1.0 - smoothstep(0.2, 0.7, length(fwidth(vMat.xy))));
    totalEmissiveRadiance += vec3(0.13, 0.22, 0.32) * (0.1 + 0.4 * cloud * cloud + 1.5 * rim);
  `]]);
  return mat;
}

/** collects fixed parts by material, one mesh each */
export function parts(scene: T.Object3D, prefix: string) {
  const by = new Map<T.Material, T.BufferGeometry[]>();
  const add = (mat: T.Material, g: T.BufferGeometry, x = 0, y = 0, z = 0) => {
    g.translate(x, y, z);
    g.deleteAttribute('uv');
    if (!by.has(mat)) by.set(mat, []);
    by.get(mat)!.push(g.index ? g.toNonIndexed() : g);
  };
  return {
    add,
    box: (mat: T.Material, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, r = 2) =>
      add(mat, new RoundedBoxGeometry(x1 - x0, y1 - y0, z1 - z0, 3, Math.min(r, (x1 - x0) / 2, (y1 - y0) / 2, (z1 - z0) / 2)), (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2),
    /** an outline standing from z0 to z1, its edges rounded by r */
    slab: (mat: T.Material, shape: T.Shape, z0: number, z1: number, r = 1.5, curve = 16) =>
      add(mat, rounded(new T.ExtrudeGeometry(shape, { depth: z1 - z0 - 2 * r, bevelThickness: r, bevelSize: r, bevelOffset: -r, bevelSegments: 3, curveSegments: curve })), 0, 0, z0 + r),
    /** a profile [radius, z] turned about an axis along z */
    turn: (mat: T.Material, profile: V2[], x: number, y: number, z: number, n = 48) => {
      const g = new T.LatheGeometry(profile.map(([r, h]) => new T.Vector2(r, h)), n);
      g.rotateX(Math.PI / 2);
      add(mat, g, x, y, z);
    },
    mount: () => {
      let i = 0;
      for (const [mat, list] of by) {
        const m = new T.Mesh(mergeGeometries(list), mat);
        m.name = `${prefix}.${i++}`;
        scene.add(m);
        for (const g of list) g.dispose();
      }
    },
  };
}
export type Parts = ReturnType<typeof parts>;

/** a screw with a cross, lying on z */
export function screw(p: Parts, s: Stuff, x: number, y: number, z: number, r = 4) {
  p.turn(s.chrome, [[r, 0], [r, 0.8], [r * 0.8, 1.6], [r * 0.45, 1.9], [0, 1.9]], x, y, z, 20);
  p.box(s.black, x - r * 0.55, x + r * 0.55, y - 0.45, y + 0.45, z + 1.4, z + 2, 0.1);
  p.box(s.black, x - 0.45, x + 0.45, y - r * 0.55, y + r * 0.55, z + 1.4, z + 2, 0.1);
}

export const polygon = (points: V2[]) => new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));

function openingPath(r: number, path = new T.Path()) {
  path.absarc(0, F.high, r, 0, Math.PI, false);
  path.absarc(0, -F.high, r, Math.PI, 2 * Math.PI, false);
  path.closePath();
  return path;
}

/** the LEDs behind the right half of the ice: up the side, round the speaker, along the crest and back under the title */
const CHAIN: V2[] = [[60, -238], [128, -224], [176, -206], [224, -196], [240, -160], [241, 30], [236, 120], [218, 178], [184, 222], [160, 250], [158, 314], [0, 316], [0, 236], [150, 236]];

/** what is to be seen through the ice: white LED boards, their posts and screws, on the silver chassis */
function chassisPicture(rect: T.Vector4) {
  const K = 2.5;
  const c = document.createElement('canvas');
  c.width = Math.round(rect.z * K);
  c.height = Math.round(rect.w * K);
  const g = c.getContext('2d')!;
  g.setTransform(K, 0, 0, -K, -rect.x * K, (rect.y + rect.w) * K);
  g.fillStyle = '#59616d';
  g.fillRect(rect.x, rect.y, rect.z, rect.w);
  const rnd = dice(77);
  for (let i = 0; i < 260; i++) {
    // ribs of the moulding
    g.fillStyle = rnd() < 0.5 ? '#39404b' : '#7d8794';
    const x = rect.x + rnd() * rect.z, y = rect.y + rnd() * rect.w;
    rnd() < 0.5 ? g.fillRect(x, y, 1.4, 12 + rnd() * 26) : g.fillRect(x, y, 12 + rnd() * 26, 1.4);
  }
  for (const s of [1, -1]) {
    g.lineJoin = 'round';
    const path = new Path2D();
    CHAIN.forEach(([x, y], i) => (i ? path.lineTo(x * s, y) : path.moveTo(x * s, y)));
    g.lineWidth = 17;
    g.strokeStyle = '#20262e';
    g.stroke(path);
    g.lineWidth = 15;
    g.strokeStyle = '#e8edf2';
    g.stroke(path);
  }
  for (let i = 0; i < 90; i++) {
    const [x, y] = [(rnd() - 0.5) * 2 * 250, rect.y + rnd() * rect.w];
    g.fillStyle = '#1b2026';
    g.beginPath();
    g.arc(x, y, 3.4, 0, 7);
    g.fill();
    g.fillStyle = '#b9c2cc';
    g.beginPath();
    g.arc(x - 0.5, y + 0.5, 2.4, 0, 7);
    g.fill();
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** the half-width of the title's plate at a height: its ends are broken, as the ice round it */
const PLATE: V2[] = [[150, 258], [157, 270], [147, 284], [154, 302], [136, 312], [64, 308], [24, 313], [0, 309]];
const PLATE_LOW: V2[] = [[150, 258], [134, 243], [92, 247], [56, 240], [22, 245], [0, 238]];

function letters(mat: T.Material) {
  const g: T.BufferGeometry[] = [];
  const { size, pitch, y } = F.title;
  TITLE.forEach((d, i) => {
    const path = new T.ShapePath();
    const w = d.split(' ');
    for (let k = 0; k < w.length; ) {
      const op = w[k++];
      const n = () => Number(w[k++]) / 1000;
      if (op === 'M') path.moveTo(n(), n());
      else if (op === 'L') path.lineTo(n(), n());
      else if (op === 'Q') path.quadraticCurveTo(n(), n(), n(), n());
    }
    // TrueType turns the outer lines clockwise
    const shapes = path.toShapes();
    // edges cut back to a ridge, as chiselled steel; the strokes are made a little heavier than the face's own
    const at = new T.ExtrudeGeometry(shapes, { depth: 0.1, bevelThickness: 0.06, bevelSize: 0.034, bevelOffset: -0.018, bevelSegments: 1, curveSegments: 6 });
    at.scale(size * 1.06, size * 1.1, size);
    at.translate((i - 1.5) * pitch - size * 0.53, y - size * 0.42, F.face + 24);
    g.push(at);
  });
  const m = new T.Mesh(mergeGeometries(g), mat);
  m.name = 'FRAME.title';
  return m;
}

export function buildFrame(scene: T.Scene, s: Stuff) {
  const p = parts(scene, 'FRAME');
  const { half: X, top, bottom, face } = F;

  // the box and the door's plate with the opening
  p.box(s.box, -X + 1, X - 1, bottom, top, F.rear, F.rear + 8, 3);
  for (const k of [-1, 1]) p.box(s.box, k > 0 ? X - 15 : -X + 1, k > 0 ? X - 1 : -X + 15, bottom, top, F.rear, -12, 2);
  p.box(s.box, -X + 1, X - 1, top - 14, top, F.rear, -12, 2);
  p.box(s.box, -X + 1, X - 1, bottom, bottom + 14, F.rear, -12, 2);
  const door = new T.Shape();
  roundedRect(door, -X, F.foot + 1, 2 * X, top - F.foot - 1, 6);
  door.holes.push(openingPath(F.opening));
  p.slab(s.navy, door, -10, face, 1.5, 64);
  // the throat of the opening, down to the board
  const ring = new T.Shape();
  openingPath(F.opening + 5, ring);
  ring.holes.push(openingPath(F.opening - 1.5));
  p.slab(s.gloss, ring, -2, face + 2, 1, 96);
  // hinges at the left, lock at the right
  for (const y of [-430, 296]) p.turn(s.chrome, [[0, -14], [5, -14], [5, 14], [0, 14]], -X - 1, y, 8, 16);
  p.turn(s.chrome, [[8, 0], [8, 3], [6.5, 4], [3, 4], [3, 2], [0, 2]], 246, -222, face + 26, 28);
  p.box(s.black, 245.4, 246.6, -225, -219, face + 27, face + 28.4, 0.2);

  // the silver edges that hold the ice
  for (const k of [-1, 1]) {
    const edge = polygon([[k * X, F.ice - 4], [k * X, 226], [k * (X - 7), 219], [k * (X - 7), -150], [k * (X - 16), -185], [k * (X - 30), F.ice - 4]]);
    p.slab(s.silver, edge, face, face + 26, 2);
    // speaker housings
    const { x, y, r } = F.speaker;
    const house = polygon([[k * X, 226], [k * X, top - 8], [k * (X - 8), top], [k * 176, top], [k * 168, top - 12], [k * 172, 262], [k * 186, 240], [k * 206, 226]]);
    const hole = new T.Path();
    hole.absarc(k * x, y, r, 0, Math.PI * 2, false);
    house.holes.push(hole);
    p.slab(s.silver, house, face, face + 38, 3, 48);
    p.turn(s.chrome, [[r + 3.4, 0], [r + 3.4, 1.6], [r + 1.2, 3.2], [r - 1, 1.4], [r - 1, -14]], k * x, y, face + 37.5, 72);
    p.turn(s.black, [[r + 1, 0], [0, 0]], k * x, y, face + 8, 32);
    for (const [dx, dy] of [[-33, 34], [34, 34], [34, -44]]) screw(p, s, k * (x + dx), y + dy, face + 38, 3.4);
  }
  const net = sheet();
  for (const k of [-1, 1]) {
    // the net bulges a little
    const g = new T.SphereGeometry(110, 48, 8, 0, Math.PI * 2, 0, Math.asin((F.speaker.r - 0.5) / 110));
    g.rotateX(Math.PI / 2);
    const { position, uv } = g.attributes;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i), position.getY(i));
    const m = new T.Mesh(g, net);
    m.name = 'FRAME.net';
    m.position.set(k * F.speaker.x, F.speaker.y, face + 28 - 105);
    scene.add(m);
  }

  // the plate of the name, and the letters
  const plate = polygon([...PLATE, ...PLATE.slice(0, -1).reverse().map(([x, y]): V2 => [-x, y]), ...PLATE_LOW.slice(1).map(([x, y]): V2 => [-x, y]), ...PLATE_LOW.slice(1, -1).reverse()]);
  p.slab(s.navy, plate, face + 4, face + 23, 1);
  const steel = calmCurves(new T.MeshStandardMaterial({ color: '#dfe4ec', metalness: 1, roughness: 0.24 }));
  // lit from below by the ice: chiselled faces turned to it are blue, those turned up are white
  patch(steel, 'letters', [['emissivemap_fragment', `
    vec3 n = normalize(vNormal);
    float up = (vMat.y - ${(F.title.y - F.title.size * 0.5).toFixed(1)}) / ${F.title.size.toFixed(1)};
    float front = smoothstep(0.9, 0.98, n.z);
    // brushed steel under a sky: bright above, a dark horizon, blue ice light below
    vec3 sky = mix(vec3(0.5, 0.6, 0.72), vec3(1.0), smoothstep(0.52, 0.95, up));
    vec3 sea = mix(vec3(0.34, 0.56, 0.86), vec3(0.03, 0.08, 0.2), smoothstep(0.05, 0.5, up));
    float brush = 0.92 + 0.16 * (matNoise(vec2(vMat.x * 0.35, vMat.y * 9.0)) - 0.5);
    vec3 face = mix(sea, sky, smoothstep(0.47, 0.52, up)) * brush;
    vec3 cut = vec3(0.75, 0.86, 1.0) * saturate(0.25 + 0.9 * n.y) + vec3(0.02, 0.1, 0.28) * saturate(-n.y);
    totalEmissiveRadiance += mix(cut, face, front) * 0.8;
    diffuseColor.rgb *= 0.35;
  `]]);
  scene.add(letters(steel));
  p.mount();

  // --- the ice
  const rect = new T.Vector4(-262, -244, 524, 572);
  const strip = new Strip(96);
  const behind: Behind = { under: chassisPicture(rect), glow: glowMap(rect, [CHAIN, CHAIN.map(([x, y]): V2 => [-x, y])], 11), strip: strip.map, rect, z: face + 1 };
  const resin = iceResin(behind);
  // the right half and the left half differ: broken ice has no twin
  for (const k of [1, -1]) {
    const ice = new Ice(k > 0 ? 4211 : 90533);
    const rnd = ice.random;
    const inner: V2[] = [], outer: V2[] = [];
    const station = (a: V2, b: V2) => (inner.push([a[0] + (rnd() - 0.3) * 5, a[1]]), outer.push(b));
    for (let y = F.ice; y < 140; y += 22 + rnd() * 13) {
      const h = y > F.high ? y - F.high : y < -F.high ? y + F.high : 0;
      const reach = Math.sqrt(Math.max(0, (F.opening + 1.5) ** 2 - h * h));
      station([Math.min(reach, 256), y], [y < -150 ? 256 - (-150 - y) * 0.27 : 254, y + (rnd() - 0.5) * 6]);
    }
    // round the shoulder: between the opening and the speaker, then along the crest
    for (const [deg, x, y] of [[38, 254, 172], [44, 252, 200], [50, 240, 222], [55, 212, 226], [60, 190, 238], [65, 176, 262], [70, 172, 296], [74, 168, 320], [78, 126, 321], [82, 84, 318], [86, 42, 322], [90, 0, 320]]) {
      const a = (deg * Math.PI) / 180;
      station([(F.opening + 1.5) * Math.cos(a), F.high + (F.opening + 1.5) * Math.sin(a)], [x, y + (deg > 74 && deg < 90 ? (rnd() - 0.5) * 7 : 0)]);
    }
    inner[inner.length - 1][0] = outer[outer.length - 1][0] = 0;
    ice.crust(inner, outer, 3, (x, y, across, random) => {
      // the hollow the title lies in
      const inside = x < 156 && y > 241 && y < 311;
      if (inside) return face + 6;
      const rim = Math.min(across, 1 - across);
      const peak = random();
      return face + (rim < 0.01 ? 7 + 9 * peak : 14 + (peak > 0.55 ? 24 : 9) * (0.45 + peak * 0.7));
    }, face - 2);
    // blocks that stand out of the crust: along the side, over the shoulder, and pointing in at the title
    const block = (x: number, y: number, z: number, dx: number, dy: number, dz: number, r: number) => ice.shard([x, y, face + z], [x + dx, y + dy, face + z + dz], r, 5 + Math.floor(rnd() * 2), 0.75);
    for (const [x, y, dy, r] of [[241, -200, 62, 11], [236, -128, 74, 13], [243, -62, 58, 10], [237, 4, 82, 14], [243, 74, 60, 11], [232, 118, 66, 14]]) block(x, y, 13, (rnd() - 0.5) * 12, dy, 12 + rnd() * 9, r);
    for (const [x, y, dx, dy, r] of [[206, 172, -34, 46, 14], [176, 208, -42, 36, 13], [150, 240, -44, 16, 11], [160, 300, -46, 12, 11], [110, 314, -50, 1, 9], [58, 315, -44, -1, 9]]) block(x, y, 14, dx, dy, 13, r);
    for (const [x, y, dx, dy, r] of [[120, 238, -38, 5, 8], [72, 239, -36, 6, 8], [30, 238, -26, -5, 7]]) block(x, y, 10, dx, dy, 9, r);
    const m = new T.Mesh(ice.geometry(k < 0), resin);
    m.name = `ICE.${k > 0 ? 'right' : 'left'}`;
    scene.add(m);
  }
  {
    // the middle of the crest and the point under the title
    const ice = new Ice(1207);
    ice.shard([0, 296, face + 22], [0, 327, face + 34], 13, 6, 0.7);
    ice.shard([-3, 250, face + 14], [0, 225, face + 26], 13, 6, 0.8);
    const m = new T.Mesh(ice.geometry(), resin);
    m.name = 'ICE.middle';
    scene.add(m);
  }
  return { strip };
}

/** the trays, the ship's wheel with its lens, the buttons for balls, the handle and the foot */
export function buildDeck(scene: T.Scene, s: Stuff) {
  const p = parts(scene, 'DECK');
  const { half: X, face } = F;
  const [u0, u1] = F.upper;
  const [l0, l1] = F.lower;

  // --- foot
  p.box(s.black, -X + 2, X - 2, F.bottom, F.foot - 1, -10, face + 2, 3);
  for (const x of [-244, 244]) for (const y of [F.bottom + 14, F.foot - 15]) screw(p, s, x, y, face + 2);

  // --- upper tray: a navy body, frosted resin round it
  const front = face + 58;
  const right: V2[] = [[250, u1 - 30], [236, u1 - 6], [92, u1 - 2], [70, u1 + 4]];
  const low: V2[] = [[70, u0], [96, u0], [112, u0 + 10], [238, u0 + 10], [250, u0 + 26]];
  const around = (inset: number): V2[] => {
    const r = right.map(([x, y]): V2 => [x - inset, y - inset]);
    const l = low.map(([x, y]): V2 => [x - inset, y + inset]);
    const half = [...l, ...r];
    return [...half, ...half.slice().reverse().map(([x, y]): V2 => [-x, y])];
  };
  const window = (x0: number, x1: number, y0: number, y1: number, r: number) => {
    const h = new T.Path();
    roundedRect(h, x0, y0, x1 - x0, y1 - y0, r);
    return h;
  };
  const wall = polygon(around(0));
  wall.holes.push(new T.Path(around(9).map(([x, y]) => new T.Vector2(x, y))));
  p.slab(s.frosted, wall, face - 1, front, 2.5);
  const sheetFront = polygon(around(8));
  const [wx0, wx1, wy0, wy1] = [-222, -72, u0 + 26, u0 + 58];
  sheetFront.holes.push(window(wx0, wx1, wy0, wy1, 9));
  p.slab(s.navy, sheetFront, front - 9, front - 3, 1.5);
  p.slab(s.navy, polygon(around(8)), face - 1, face + 8, 1);
  const trim = new T.Shape();
  roundedRect(trim, wx0 - 3, wy0 - 3, wx1 - wx0 + 6, wy1 - wy0 + 6, 11);
  trim.holes.push(window(wx0, wx1, wy0, wy1, 9));
  p.slab(s.chrome, trim, front - 4, front - 1.4, 0.8);
  // the floor of the tray, falling towards the launcher
  {
    const floor = new RoundedBoxGeometry(wx1 - wx0 + 16, 4, front - face - 12, 2, 1);
    floor.rotateZ(-0.05);
    p.add(s.black, floor, (wx0 + wx1) / 2, wy0 - 1, (front + face) / 2);
  }

  // --- the wheel
  const [bx, by] = F.button;
  const z = front - 2;
  p.turn(s.navy, [[52, -14], [52, 0], [49, 4], [40, 5], [40, 0]], bx, by, z, 72);
  p.turn(s.chrome, [[49.5, 3], [51, 7], [50, 12], [46, 15], [41.5, 14], [39, 10], [38.5, 3]], bx, by, z, 96);
  for (let i = 0; i < 8; i++) {
    const g = new T.LatheGeometry(([[0, 0], [3, 0], [3, 2], [2.1, 3.5], [2.4, 6], [3.9, 9.5], [4.2, 12.5], [3.4, 15.5], [1.6, 17.2], [0, 17.5]] as V2[]).map(([r, h]) => new T.Vector2(r, h)), 24);
    g.translate(0, 49, 0);
    g.rotateZ((i * Math.PI) / 4);
    p.add(s.chrome, g, bx, by, z + 8.5);
  }
  const lens = new T.MeshPhysicalMaterial({ color: '#d2520c', roughness: 0.05, specularIntensity: 0.8, emissive: '#ff6a10', emissiveIntensity: 0.55 });
  const glow = { value: 1 };
  lens.onBeforeCompile = (shader) => {
    shader.uniforms.lensGlow = glow;
    shader.vertexShader = 'varying vec3 vLens;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLens = position;');
    // a signal lamp: rings of a stepped lens over a grid of ribs, brightest over the lamp
    shader.fragmentShader = 'varying vec3 vLens; uniform float lensGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `
      #include <emissivemap_fragment>
      vec3 eye = normalize(vViewPosition);
      vec2 q = vLens.xy - eye.xy * 7.0;
      float r = length(q);
      float fine = 1.0 - smoothstep(0.25, 0.8, fwidth(r) / 1.6);
      float ring = fract(r / 3.1);
      float rib = fract(atan(q.y, q.x) * 9.5493);
      float step1 = mix(0.6, smoothstep(0.0, 0.85, ring) * (1.0 - smoothstep(0.9, 1.0, ring)), fine);
      float lamp = exp(-r * r / 420.0);
      float body = (0.22 + 0.95 * lamp) * (0.5 + 0.8 * step1) * (0.86 + 0.14 * smoothstep(0.0, 0.3, min(rib, 1.0 - rib)));
      totalEmissiveRadiance = mix(vec3(1.0, 0.13, 0.008), vec3(1.0, 0.52, 0.12), saturate(lamp * 1.1)) * body * lensGlow * 1.5;
      diffuseColor.rgb *= 0.35 + 0.5 * step1;`);
  };
  const cap = new T.LatheGeometry(Array.from({ length: 20 }, (_, i) => new T.Vector2(38.5 * Math.cos((i / 19) * Math.PI / 2), 13 * Math.sin((i / 19) * Math.PI / 2))), 72);
  cap.rotateX(Math.PI / 2);
  const button = new T.Mesh(calmed(cap), calmCurves(lens));
  button.name = 'DECK.button';
  button.position.set(bx, by, z + 5);
  scene.add(button);

  // --- the buttons for balls and the figures left on the card
  const keys = new T.MeshPhysicalMaterial({ color: '#dfe5ec', roughness: 0.25, emissive: '#5a88b8', emissiveIntensity: 0.25 });
  const panel = new T.Shape();
  roundedRect(panel, 98, u0 + 28, 128, 42, 6);
  p.slab(s.gloss, panel, front - 5, front - 0.5, 1);
  for (const [i, text] of ['玉貸', '返却'].entries()) {
    const x = 170 + i * 32;
    p.box(keys, x - 12, x + 12, u0 + 36, u0 + 53, front - 3, front + 4, 2.5);
    const t = legend(text, 22, 7, '#cfd8e2');
    t.position.set(x, u0 + 61, front - 0.2);
    scene.add(t);
  }
  p.box(s.black, 106, 148, u0 + 36, u0 + 58, front - 3, front + 0.4, 1.5);

  // --- lower tray: a frosted bowl with a navy bottom, left of the handle
  const lowFront = face + 78;
  const bowl = (inset: number): V2[] => [[-244 + inset, l1 - 16 - inset], [-230 + inset, l1 - inset], [118 - inset, l1 - inset], [132 - inset, l1 - 16 - inset], [132 - inset, l0 + 20 + inset * 0.4], [116 - inset, l0 + inset], [-228 + inset, l0 + inset], [-244 + inset, l0 + 20 + inset * 0.4]];
  const rim = polygon(bowl(0));
  rim.holes.push(new T.Path(bowl(7).map(([x, y]) => new T.Vector2(x, y))));
  p.slab(s.frosted, rim, face - 1, lowFront - 14, 2.5);
  // its front is lower than its sides, so that a hand gets in
  p.slab(s.frosted, polygon([[-242, l0 + 34], [-242, l0 + 20], [-227, l0 + 1], [115, l0 + 1], [130, l0 + 20], [130, l0 + 34], [116, l0 + 27], [-228, l0 + 27]]), lowFront - 15, lowFront, 3);
  p.slab(s.navy, polygon(bowl(6)), face - 1, face + 3, 0.6);
  p.box(s.black, -236, 124, l0 + 6, l0 + 10, face, lowFront - 6, 1);
  // the mouth the balls come out of
  const outlet = new T.Shape();
  outlet.absellipse(-150, l0 + 40, 30, 13, 0, Math.PI * 2, false, 0);
  p.slab(s.black, outlet, face + 2, face + 5, 0.8, 32);
  // the lever that empties it
  p.box(s.black, -78, -34, l0 - 1, l0 + 5, lowFront - 8, lowFront + 5, 2);

  // --- the handle
  const [hx, hy] = F.handle;
  p.turn(s.gloss, [[52, 0], [51, 6], [45, 16], [42, 34], [41, 38], [0, 38]], hx, hy, face - 1, 72);
  const grip = new T.Group();
  grip.name = 'HANDLE';
  grip.position.set(hx, hy, face + 38);
  const g = parts(grip, 'HANDLE');
  g.turn(s.chrome, [[38, 0], [40, 2], [40, 12], [38, 15], [33, 16.5], [31, 15], [31, 0]], 0, 0, 0, 96);
  for (const a of [96, 214, 332]) {
    const lug = new RoundedBoxGeometry(9, 16, 11, 4, 4.2);
    lug.translate(0, 43, 7);
    lug.rotateZ((a * Math.PI) / 180 - Math.PI / 2);
    g.add(s.chrome, lug);
  }
  g.mount();
  scene.add(grip);
  // the still cap: a compass rose under a clear dome
  const rose = document.createElement('canvas');
  rose.width = rose.height = 256;
  const c = rose.getContext('2d')!;
  c.fillStyle = '#0a1734';
  c.fillRect(0, 0, 256, 256);
  c.translate(128, 128);
  for (let i = 0; i < 16; i++) {
    c.save();
    c.rotate((i * Math.PI) / 8);
    const r = i % 4 === 0 ? 108 : i % 2 === 0 ? 76 : 44;
    for (const k of [-1, 1]) {
      c.fillStyle = k > 0 ? '#e6ebf0' : '#76859a';
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(k * 15, -16);
      c.lineTo(0, 0);
      c.fill();
    }
    c.restore();
  }
  c.strokeStyle = '#9fb0c4';
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 116, 0, 7);
  c.stroke();
  const roseMap = new T.CanvasTexture(rose);
  roseMap.colorSpace = T.SRGBColorSpace;
  roseMap.anisotropy = 4;
  const domeMat = new T.MeshPhysicalMaterial({ map: roseMap, roughness: 0.04, specularIntensity: 1 });
  domeMat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vDome;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDome = position;');
    shader.fragmentShader = 'varying vec3 vDome;\n' + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      vec3 domeEye = normalize(vViewPosition);
      vec3 ray = refract(-domeEye, normalize(vNormal), 0.67);
      vec2 rose = vDome.xy + ray.xy / max(0.3, -ray.z) * (vDome.z + 2.0);
      diffuseColor.rgb *= texture2D(map, rose / 62.0 + 0.5).rgb;`);
  };
  const dome = new T.LatheGeometry(Array.from({ length: 20 }, (_, i) => new T.Vector2(31 * Math.cos((i / 19) * Math.PI / 2), 17 * Math.sin((i / 19) * Math.PI / 2))), 64);
  dome.rotateX(Math.PI / 2);
  const still = new T.Mesh(calmed(dome), domeMat);
  still.name = 'HANDLE.cap';
  still.position.set(hx, hy, face + 51);
  scene.add(still);
  // balls waiting in the upper tray (at rest: they move with the trays of stage 4, step 5)
  {
    const at: T.Matrix4[] = [];
    const d = 11.1, slope = -0.05;
    for (let row = 0; row < 4; row++) for (let i = 0; i < 13; i++) {
      const x = wx0 + 4 + i * d + (row % 2) * (d / 2);
      if (x < wx1 + 2) at.push(new T.Matrix4().makeTranslation(x, wy0 + 7 + (x - (wx0 + wx1) / 2) * slope, front - 16 - row * d * 0.87));
    }
    const balls = new T.InstancedMesh(new T.SphereGeometry(5.5, 24, 16), s.chrome, at.length);
    balls.name = 'DECK.balls';
    at.forEach((m, i) => balls.setMatrixAt(i, m));
    scene.add(balls);
  }
  p.mount();
  return { button, grip, glow, tray: { x0: wx0, x1: wx1, y: wy0 + 1, z0: face + 9, z1: front - 10 }, bowl: { x0: -234, x1: 122, y: l0 + 10, z0: face + 4, z1: lowFront - 15 } };
}
const calmed = (g: T.BufferGeometry) => (g.computeVertexNormals(), g);
