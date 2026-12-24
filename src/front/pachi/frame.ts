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
  navy.roughness = 0.22;
  navy.specularIntensity = 0.5;
  navy.clearcoat = 0.35;
  const frosted = milky();
  const alloy = new T.MeshStandardMaterial({ color: '#7d838c', metalness: 1, roughness: 0.42 });
  return { silver, navy, frosted, alloy, chrome: plating(), black: grainBlack(), gloss: glossBlack(), box: board() };
}

/** frosted clear resin: light goes into it at one side and comes out at another, so its edges are bright and its body is deep */
function milky() {
  const mat = new T.MeshPhysicalMaterial({ color: '#1d2835', roughness: 0.2, specularIntensity: 0.9 });
  patch(mat, 'milky', [['emissivemap_fragment', `
    float facing = saturate(dot(normalize(vNormal), normalize(vViewPosition)));
    float rim = pow(1.0 - facing, 2.2);
    // what is moulded into its back: uneven facets, blurred by the frost and shifted by the depth
    vec3 look = inverseTransformDirection(normalize(vViewPosition), viewMatrix);
    vec2 deep = vMat.xy - look.xy * 9.0;
    vec2 q = mat2(0.9, 0.45, -0.6, 0.8) * deep / 26.0;
    q += 0.1 * vec2(sin(q.y * 2.1), sin(q.x * 1.7 + 1.0));
    vec2 c = floor(q), f = fract(q);
    float upper = smoothstep(-0.05, 0.05, f.x + f.y - 1.0);
    float facet = mix(matHash(c), matHash(c + 19.0), upper);
    float seam = min(min(min(f.x, f.y), min(1.0 - f.x, 1.0 - f.y)), abs(f.x + f.y - 1.0) * 0.7);
    float body = 0.12 + 0.3 * facet * (0.4 + 0.6 * f.x) + 0.12 * matNoise(deep * 0.07) + 0.16 * (1.0 - smoothstep(0.0, 0.07, seam));
    totalEmissiveRadiance += mix(vec3(0.06, 0.13, 0.27), vec3(0.42, 0.56, 0.7), saturate(body * 1.3 + 0.55 * rim)) * (0.1 + body + 0.8 * rim);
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
    at.translate((i - 1.5) * pitch - size * 0.53, y - size * 0.42, F.face + 24 + F.brow);
    g.push(at);
  });
  const m = new T.Mesh(mergeGeometries(g), mat);
  m.name = 'FRAME.title';
  return m;
}

/** how much further the ice stands out than its own thickness: most at the brow, nothing at the edge of the opening */
function stand(x: number, y: number, z: number) {
  if (z < F.face + 1) return z;
  const off = Math.hypot(x, Math.max(0, Math.abs(y) - F.high)) - F.opening;
  const ease = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  return z + (16 + (F.brow - 16) * ease((y - 110) / 130)) * ease(off / 26);
}

export function buildFrame(scene: T.Scene, s: Stuff) {
  const p = parts(scene, 'FRAME');
  const { half: X, top, bottom, face, side, horn } = F;

  // the outer frame that stands in the island: ribbed aluminium at the sides, beams above and below; behind it, narrower, the works
  const { shell } = F;
  for (const k of [-1, 1]) {
    const [z0, z1] = shell;
    const profile: V2[] = [[X - 16, z0], [X - 1, z0]];
    for (let z = z0 + 6; z < z1 - 5; z += 5.2) profile.push([X - 1, z], [X - 2.6, z + 0.5], [X - 2.6, z + 2.4], [X - 1, z + 2.9]);
    profile.push([X - 1, z1], [X - 16, z1]);
    const post = new T.ExtrudeGeometry(polygon(profile.map(([x, z]): V2 => [k * x, -z])), { depth: top - bottom - 40, bevelEnabled: false });
    p.add(s.alloy, post.rotateX(-Math.PI / 2), 0, bottom + 20, 0);
    for (const y of [bottom + 34, -250, 60, top - 34]) p.add(s.chrome, new T.CylinderGeometry(3.2, 3.2, 1.4, 20).rotateZ(Math.PI / 2), k * (X - 0.6), y, (z0 + z1) / 2);
  }
  p.box(s.box, -X + 1, X - 1, top - 20, top, shell[0], shell[1], 1.5);
  p.box(s.box, -X + 1, X - 1, bottom, bottom + 20, shell[0], shell[1], 1.5);
  p.box(s.black, -X + 24, X - 24, bottom + 66, top - 24, F.rear, shell[0] + 4, 3);
  p.box(s.black, -X + 60, X - 60, -330, 200, F.rear - 34, F.rear + 2, 4);
  // the door: a black tray, a gap, and the coloured plate with the opening
  const door = (inset: number) => {
    const shape = new T.Shape();
    roundedRect(shape, -X + inset, F.foot + 1 + inset, 2 * (X - inset), top - F.foot - 1 - 2 * inset, 6);
    shape.holes.push(openingPath(F.opening));
    return shape;
  };
  p.slab(s.black, door(1), shell[1] + 2, 6, 1.2, 64);
  p.slab(s.black, door(3.5), 4, 10, 0.2, 64);
  p.slab(s.navy, door(0), 8, face, 2.4, 64);
  // the throat of the opening, down to the board
  const ring = new T.Shape();
  openingPath(F.opening + 5, ring);
  ring.holes.push(openingPath(F.opening - 1.5));
  p.slab(s.gloss, ring, -2, face + 2, 1, 96);
  // it hangs on two pins at the left; the lock is at the right
  for (const [y, up] of [[top + 1, 1], [F.foot - 3, -1]]) {
    for (const [dy, x1, z1] of [[0, 52, 16], [-4.4 * up, 40, 21]]) {
      const leaf = new T.Shape();
      leaf.moveTo(-X + x1, shell[1] - 24).lineTo(-X + x1, shell[1] + 4).lineTo(-X + 26, z1).absarc(-X + 13, z1, 9, 0, Math.PI, false);
      leaf.lineTo(-X + 1, shell[1] - 24);
      p.add(s.chrome, new T.ExtrudeGeometry(leaf, { depth: 2.4, bevelEnabled: false, curveSegments: 12 }).rotateX(Math.PI / 2), 0, y + dy + 1.2, 0);
    }
    p.add(s.chrome, new T.CylinderGeometry(4, 4, 13, 24), -X + 13, y - 2 * up, 16);
    p.add(s.chrome, new T.SphereGeometry(4, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.5, 1).rotateX(up > 0 ? 0 : Math.PI), -X + 13, y + 4.5 * up, 16);
  }
  p.turn(s.chrome, [[11, 0], [11, 3], [9.4, 4.4], [8, 4.4], [7.4, 3], [6.4, 3.4], [3, 3.4], [3, 1.6], [0, 1.6]], 246, -222, face + side, 36);
  p.box(s.black, 245.3, 246.7, -225.4, -218.6, face + side + 1, face + side + 2.8, 0.2);

  // the silver edges that hold the ice
  for (const k of [-1, 1]) {
    const edge = polygon([[k * X, F.ice - 4], [k * X, 226], [k * (X - 7), 219], [k * (X - 7), -150], [k * (X - 16), -185], [k * (X - 30), F.ice - 4]]);
    p.slab(s.silver, edge, face, face + side, 3);
    // speaker housings
    const { x, y, r } = F.speaker;
    const house = polygon([[k * X, 226], [k * X, top - 8], [k * (X - 8), top], [k * 176, top], [k * 168, top - 12], [k * 172, 262], [k * 186, 240], [k * 206, 226]]);
    const hole = new T.Path();
    hole.absarc(k * x, y, r, 0, Math.PI * 2, false);
    house.holes.push(hole);
    p.slab(s.silver, house, face, face + horn, 5, 48);
    // slots in its side let the sound out there too
    for (let i = 0; i < 6; i++) p.box(s.black, k > 0 ? X - 1.5 : -X - 0.4, k > 0 ? X + 0.4 : -X + 1.5, 250 + i * 9, 253.4 + i * 9, face + 16, face + horn - 16, 0.6);
    p.turn(s.chrome, [[r + 3.4, 0], [r + 3.4, 1.6], [r + 1.2, 3.2], [r - 1, 1.4], [r - 1, -14]], k * x, y, face + horn - 0.5, 72);
    p.turn(s.black, [[r + 1, 0], [0, 0]], k * x, y, face + horn - 30, 32);
    for (const [dx, dy] of [[-33, 34], [34, 34], [34, -44]]) screw(p, s, k * (x + dx), y + dy, face + horn, 3.4);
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
    m.position.set(k * F.speaker.x, F.speaker.y, face + horn - 10 - 105);
    scene.add(m);
  }

  // the plate of the name, and the letters
  const plate = polygon([...PLATE, ...PLATE.slice(0, -1).reverse().map(([x, y]): V2 => [-x, y]), ...PLATE_LOW.slice(1).map(([x, y]): V2 => [-x, y]), ...PLATE_LOW.slice(1, -1).reverse()]);
  p.slab(s.navy, plate, face + 4, face + 23 + F.brow, 1);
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
    ice.push(stand);
    const m = new T.Mesh(ice.geometry(k < 0), resin);
    m.name = `ICE.${k > 0 ? 'right' : 'left'}`;
    scene.add(m);
  }
  {
    // the middle of the crest and the point under the title
    const ice = new Ice(1207);
    ice.shard([0, 296, face + 22], [0, 327, face + 34], 13, 6, 0.7);
    ice.shard([-3, 250, face + 14], [0, 225, face + 26], 13, 6, 0.8);
    ice.push(stand);
    const m = new T.Mesh(ice.geometry(), resin);
    m.name = 'ICE.middle';
    scene.add(m);
  }
  return { strip };
}
