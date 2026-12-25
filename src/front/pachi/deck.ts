import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { segWindow } from '../counter-face.ts';
import { legend } from '../fittings.ts';
import { calmCurves, plating } from '../materials.ts';
import { roundedRect } from '../scene.ts';
import { FRAME as F } from './chassis.ts';
import { BOWL, bowlFloor, bowlPath, FOLD, front, LEAN, sideOf, slopes, TRAY, trayFloor, trayFloorAt, trayWall } from './deck-shape.ts';
import { parts, polygon, screw, type Stuff } from './frame.ts';
import type { V2 } from './ice.ts';
import { type TrayBalls, MOST_TRAY } from './tray-balls.ts';
import { beside, loft, skinOver, soften, type V3 } from './loft.ts';

/** what was made flat at z = 0 is laid on the leaning front of the unit */
function lay<G extends T.BufferGeometry>(g: G, side = 0 as -1 | 0 | 1) {
  const [a, b] = slopes(side);
  const { position, normal } = g.attributes;
  const zero = front(side * FOLD, 0) + side * -a * FOLD;
  for (let i = 0; i < position.count; i++) {
    position.setZ(i, position.getZ(i) + zero + a * position.getX(i) + b * position.getY(i));
    const n = new T.Vector3(normal.getX(i) - a * normal.getZ(i), normal.getY(i) - b * normal.getZ(i), normal.getZ(i)).normalize();
    normal.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** the part of an outline between two uprights */
function between(points: V2[], x0: number, x1: number): V2[] {
  const cut = (list: V2[], keep: (x: number) => boolean, at: number) => list.flatMap((p, i): V2[] => {
    const q = list[(i + 1) % list.length];
    const cross: V2[] = keep(p[0]) !== keep(q[0]) ? [[at, p[1] + ((q[1] - p[1]) * (at - p[0])) / (q[0] - p[0])]] : [];
    return keep(p[0]) ? [p, ...cross] : cross;
  });
  return cut(cut(points, (x) => x >= x0, x0), (x) => x <= x1, x1);
}

/** a belaying pin, as on a ship's wheel, pointing up from y = 0 */
const PIN: V2[] = [[0, 0], [3, 0], [3, 2], [2.1, 3.5], [2.4, 6], [3.9, 9.5], [4.2, 12.5], [3.4, 15.5], [1.6, 17.2], [0, 17.5]];
const pin = (scale: number) => new T.LatheGeometry(PIN.map(([r, h]) => new T.Vector2(r * scale, h * scale)), 24);
const calmed = (g: T.BufferGeometry) => (g.computeVertexNormals(), g);

/** the outline of the upper unit seen from the front, made smaller by `inset`; anticlockwise */
function outline(inset: number): V2[] {
  const [u0, u1] = F.upper;
  const right: V2[] = [[250, u1 - 30], [236, u1 - 6], [92, u1 - 2], [70, u1 + 4]].map(([x, y]) => [x - inset, y - inset]);
  const low: V2[] = [[70, u0], [96, u0], [112, u0 + 13], [238, u0 + 13], [250, u0 + 26]].map(([x, y]) => [x - inset, y + inset]);
  const half = [...low, ...right];
  return [...half, ...half.slice().reverse().map(([x, y]): V2 => [-x, y])];
}
/** height of the unit's upper edge */
const crest = (x: number) => {
  const a = Math.abs(x);
  const u = F.upper[1];
  return a <= 70 ? u + 4 : a <= 92 ? u + 4 - ((a - 70) / 22) * 6 : a <= 236 ? u - 2 - ((a - 92) / 144) * 4 : u - 6 - ((a - 236) / 14) * 24;
};

export function buildDeck(scene: T.Scene, s: Stuff) {
  const p = parts(scene, 'DECK');
  const { half: X, face } = F;

  // --- foot
  p.box(s.black, -X + 2, X - 2, F.bottom, F.foot - 1, -10, face + 2, 3);
  p.box(s.black, -X + 34, X - 34, F.bottom + 12, F.foot - 13, face, face + 4.5, 2);
  for (const x of [-244, 244]) for (const y of [F.bottom + 14, F.foot - 15]) screw(p, s, x, y, face + 2);

  const keys = upper(p, s, scene);
  const wheel = buildWheel(scene, s);
  const drain = lower(p, s, scene);
  const handle = buildHandle(scene, s);
  p.mount();
  const { balls, place } = buildBalls(scene);
  // where the moving parts rest, and the way the front's keys go in
  const [a, b] = slopes(1);
  const rests = { buttonRest: wheel.button.position.z, stopRest: handle.stop.position.z, purgeRest: keys.purge.position.y, slideRest: drain.slide.position.x, lidRest: drain.lid.position.x, keyWay: new T.Vector3(-a, -b, 1).normalize() };
  return { ...wheel, ...keys, ...drain, ...handle, ...rests, balls, place };
}
type P = ReturnType<typeof parts>;

function upper(p: P, s: Stuff, scene: T.Scene) {
  const { face } = F;
  // the frosted rim goes round the unit; where the tray is open to the hand it is only a rim
  const outer = outline(0), inner = outline(9);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const [a, b, c, d] = [outer[i], outer[j], inner[i], inner[j]];
    const top = Math.min(a[1], b[1]) > F.upper[1] - 12;
    const cuts = [0, ...[-FOLD, FOLD].map((x) => (x - a[0]) / (b[0] - a[0])).filter((t) => t > 0.001 && t < 0.999), 1].sort((m, n) => m - n);
    const section: V2[] = [[0, -2.5], [0.09, -0.7], [0.28, 0], [0.72, 0], [0.91, -0.7], [1, -2.5], [1, NaN], [0, NaN], [0, -2.5]];
    const lines = cuts.map((t) => section.map(([k, dz]): V3 => {
      const x = (a[0] + (b[0] - a[0]) * t) * (1 - k) + (c[0] + (d[0] - c[0]) * t) * k;
      const y = (a[1] + (b[1] - a[1]) * t) * (1 - k) + (c[1] + (d[1] - c[1]) * t) * k;
      const z = front(x, y);
      return [x, y, Number.isNaN(dz) ? (top ? z - 14 : face - 1) : z + dz];
    }));
    p.add(s.frosted, skinOver(lines));
  }

  // the navy front in its three planes, with the window over the balls
  const [wx0, wx1, wy0, wy1] = [-222, -78, F.upper[0] + 28, F.upper[0] + 60];
  const frontLine = outline(8);
  for (const side of [-1, 0, 1] as const) {
    const shape = polygon(between(frontLine, side < 0 ? -300 : side ? FOLD : -FOLD, side > 0 ? 300 : side ? -FOLD : FOLD));
    if (side < 0) {
      const hole = new T.Path();
      roundedRect(hole, wx0, wy0, wx1 - wx0, wy1 - wy0, 9);
      shape.holes.push(hole);
    }
    p.add(s.navy, lay(new T.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: false, curveSegments: 12 }).translate(0, 0, -8.5), side));
  }
  const bezel = (grow: number) => {
    const line = new T.Shape();
    roundedRect(line, wx0 - grow, wy0 - grow, wx1 - wx0 + 2 * grow, wy1 - wy0 + 2 * grow, 9 + grow);
    return line;
  };
  const trim = bezel(3);
  trim.holes.push(bezel(0));
  p.add(s.chrome, lay(new T.ExtrudeGeometry(trim, { depth: 5, bevelThickness: 1, bevelSize: 1, bevelOffset: -1, bevelSegments: 3, curveSegments: 12 }).translate(0, 0, -6.6), -1));
  const pane = new T.Mesh(lay(new T.ShapeGeometry(bezel(1), 10).translate(0, 0, -5), -1), new T.MeshPhysicalMaterial({ color: '#9fc4e8', roughness: 0.03, transparent: true, opacity: 0.12, specularIntensity: 1, depthWrite: false }));
  pane.name = 'DECK.pane';
  pane.renderOrder = 4;
  scene.add(pane);

  // inside: the back, the floor falling to the right, the wall that narrows it to a groove one ball wide
  const { x0, x1, back, top } = TRAY;
  p.box(s.navy, -249, 249, F.upper[0] + 1, F.ice + 1, face - 2, back, 0.5);
  const along = (u: number) => x0 + (x1 - x0) * u;
  p.add(s.black, loft(80, 6, (u, v) => {
    const x = along(u), z = back + (trayWall(x) + 2 - back) * (1 - v);
    return [x, trayFloorAt(x, z), z];
  }));
  // under its front edge, to be seen through the window
  p.add(s.navy, loft(20, 1, (u, v) => {
    const x = -232 + 156 * u;
    const y = trayFloor(x) - 16 * (1 - v);
    return [x, y, front(x, y) - 8.6];
  }));
  const rise = (x: number) => Math.min(top, crest(x) - 4);
  p.add(s.navy, loft(80, 4, (u, v) => {
    const x = x1 - (x1 - x0) * u;
    return [x, trayFloor(x) + (rise(x) - trayFloor(x)) * v, trayWall(x) + 1.5 * v * v];
  }));
  // the top between that wall and the rim, and the shelf at the right
  p.add(s.navy, loft(80, 2, (u, v) => {
    const x = along(u), y = rise(x), z = trayWall(x) + 1.5;
    return [x, y, z + (Math.max(z, front(x, y) - 8) - z) * (1 - v)];
  }));
  p.add(s.navy, loft(12, 1, (u, v) => {
    const x = x1 + (241 - x1) * u, y = rise(x);
    return [x, y, face + (front(x, y) - 7 - face) * (1 - v)];
  }));
  p.box(s.gloss, x1 - 1, x1 + 3, trayFloor(x1) - 2, top + 0.6, face, back + TRAY.lane + 4, 0.8);
  // the mouth in the back the balls are paid through
  p.box(s.chrome, -219, -171, -276, -247, back - 1, back + 2.4, 1.2);
  p.box(s.black, -216, -174, -274, -249, back, back + 2.8, 0.4);
  // the key that lets the upper tray down into the lower one
  p.box(s.gloss, 100, 128, top - 3, top + 1.4, face + 26, face + 64, 1.2);
  const purge = part(scene, 'DECK.purge', 114, top + 5, face + 45, (q) => {
    q.box(s.black, -10, 10, -5, 0, -15, 15, 2);
    for (let i = 0; i < 4; i++) q.box(s.black, -8, 8, -1, 1, -8 + i * 5, -6 + i * 5, 0.6);
  });

  // --- the buttons for balls and the figures left on the card
  const y0 = F.upper[0] + 28;
  const panel = new T.Shape();
  roundedRect(panel, 98, y0, 128, 42, 6);
  p.add(s.gloss, lay(new T.ExtrudeGeometry(panel, { depth: 3, bevelThickness: 1, bevelSize: 1, bevelOffset: -1, bevelSegments: 3, curveSegments: 10 }).translate(0, 0, -4), 1));
  const box = (mat: T.Material, a: number, b: number, c: number, d: number, z0: number, z1: number, r: number) =>
    p.add(mat, lay(new RoundedBoxGeometry(b - a, d - c, z1 - z0, 3, r).translate((a + b) / 2, (c + d) / 2, (z0 + z1) / 2), 1));
  // each key has its own lamp: lit while it can be used
  const [lend, eject] = (['玉貸', '返却'] as const).map((text, i) => {
    const x = 170 + i * 32;
    box(s.black, x - 13.4, x + 13.4, y0 + 6.6, y0 + 26.4, -2, 1, 1.4);
    const lamp = new T.MeshPhysicalMaterial({ color: '#5c6b80', roughness: 0.25, emissive: '#7ec0ff', emissiveIntensity: 0 });
    const key = new T.Mesh(lay(new RoundedBoxGeometry(24, 17, 6.5, 3, 2.5).translate(x, y0 + 16.5, 1.25), 1), lamp);
    // its origin where the finger meets it
    const at = new T.Vector3(x, y0 + 16.5, front(x, y0 + 16.5) + 4.5);
    key.geometry.translate(-at.x, -at.y, -at.z);
    key.position.copy(at);
    key.name = i ? 'DECK.back' : 'DECK.lend';
    scene.add(key);
    const t = legend(text, 22, 7, '#cfd8e2');
    lay(t.geometry.translate(x, y0 + 33, 0.6), 1);
    scene.add(t);
    return { key, rest: at, lamp };
  });
  box(s.black, 106, 148, y0 + 8, y0 + 30, -2, 0.9, 1.2);
  const card = figures(scene, 127, y0 + 19);
  return { purge, lend, back: eject, card };
}

/** a part that moves, made round its own origin */
function part(parent: T.Object3D, name: string, x: number, y: number, z: number, make: (p: P) => void) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent.add(g);
  const p = parts(g, name);
  make(p);
  p.mount();
  return g;
}

/** what is left on the card, in hundreds of yen: three red figures behind smoked resin */
function figures(scene: T.Scene, x: number, y: number) {
  const c = document.createElement('canvas');
  [c.width, c.height] = [38 * 12, 18 * 12];
  const g = c.getContext('2d')!;
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const face = new T.Mesh(lay(new T.PlaneGeometry(38, 18).translate(x, y, 1.1), 1), new T.MeshBasicMaterial({ map, toneMapped: false }));
  face.name = 'DECK.card';
  scene.add(face);
  let shown: number | null | undefined;
  const show = (yen: number | null) => {
    if (yen === shown) return;
    shown = yen;
    g.setTransform(12, 0, 0, 12, 0, 0);
    g.fillStyle = '#0a0b0e';
    g.fillRect(0, 0, 38, 18);
    segWindow(g, 5.6, 2.8, 12.4, 3, yen === null ? '' : String(Math.floor(yen / 100)), yen === null ? null : '#ff4a30');
    map.needsUpdate = true;
  };
  show(null);
  return { show };
}

/** the balls in both trays: where tray-balls.ts says; those under others are darker */
function buildBalls(scene: T.Scene) {
  const balls = new T.InstancedMesh(new T.SphereGeometry(5.5, 18, 11), plating(), MOST_TRAY);
  balls.name = 'DECK.balls';
  balls.count = 0;
  balls.frustumCulled = false;
  const tone = new Float32Array(MOST_TRAY * 3).fill(1);
  balls.instanceColor = new T.InstancedBufferAttribute(tone, 3);
  scene.add(balls);
  const m = balls.instanceMatrix.array;
  for (let i = 0; i < MOST_TRAY; i++) balls.setMatrixAt(i, new T.Matrix4());
  const place = (trays: TrayBalls) => {
    balls.count = trays.n;
    for (let i = 0; i < trays.n; i++) {
      m[i * 16 + 12] = trays.x[i];
      m[i * 16 + 13] = trays.y[i];
      m[i * 16 + 14] = trays.z[i];
      // less light gets to the back, under what stands over it
      const near = Math.min(1, (trays.z[i] - F.face) / 85);
      const to = (0.5 + 0.5 * near) / (1 + 0.35 * trays.over[i]);
      // slowly, so that a ball rolling past does not flash
      const t = tone[i * 3] + (to - tone[i * 3]) * 0.2;
      tone[i * 3] = tone[i * 3 + 1] = tone[i * 3 + 2] = t;
    }
    balls.instanceMatrix.needsUpdate = balls.instanceColor!.needsUpdate = true;
  };
  return { balls, place };
}

/** the ship's wheel with its lens: leaning as the front it stands on */
function buildWheel(scene: T.Scene, s: Stuff) {
  const wheel = new T.Group();
  wheel.name = 'WHEEL';
  const [bx, by] = F.button;
  wheel.position.set(bx, by, front(bx, by) - 1);
  wheel.rotation.x = -Math.atan(LEAN);
  scene.add(wheel);
  const p = parts(wheel, 'DECK.wheel');
  p.turn(s.navy, [[55, -34], [55, -3], [52, 1], [49, 4], [40, 5], [40, 0]], 0, 0, 0, 72);
  p.turn(s.chrome, [[49.5, 3], [51, 7], [50, 12], [46, 15], [41.5, 14], [39, 10], [38.5, 3]], 0, 0, 0, 96);
  for (let i = 0; i < 8; i++) p.add(s.chrome, pin(1).translate(0, 49, 0).rotateZ((i * Math.PI) / 4), 0, 0, 8.5);
  for (let i = 0; i < 8; i++) p.turn(s.gloss, [[2.2, 0], [2, 0.7], [0, 1]], 45.6 * Math.cos(((i + 0.5) * Math.PI) / 4), 45.6 * Math.sin(((i + 0.5) * Math.PI) / 4), 14.6, 16);
  p.mount();

  const lens = new T.MeshPhysicalMaterial({ color: '#d2520c', roughness: 0.05, specularIntensity: 0.8, emissive: '#ff6a10', emissiveIntensity: 0.55 });
  const glow = { value: 1 };
  lens.onBeforeCompile = (shader) => {
    shader.uniforms.lensGlow = glow;
    shader.vertexShader = 'varying vec3 vLens; varying vec3 vLensEye;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vLens = position; vLensEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;');
    // a signal lamp: rings of a stepped lens over a grid of ribs, brightest over the lamp
    shader.fragmentShader = 'varying vec3 vLens; varying vec3 vLensEye; uniform float lensGlow;\n' + shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `
      #include <emissivemap_fragment>
      vec3 eye = normalize(vLensEye);
      vec2 q = vLens.xy - eye.xy * (6.0 + 0.5 * vLens.z);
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
  const cap = new T.LatheGeometry(Array.from({ length: 24 }, (_, i) => new T.Vector2(38.5 * Math.cos((i / 23) * Math.PI / 2), 21 * Math.sin((i / 23) * Math.PI / 2))), 72);
  cap.rotateX(Math.PI / 2);
  const button = new T.Mesh(calmed(cap), calmCurves(lens));
  button.name = 'DECK.button';
  button.position.z = 5;
  wheel.add(button);
  return { button, glow };
}

/** the lower tray: a frosted bowl left of the handle; a hand gets in over its low front */
function lower(p: P, s: Stuff, scene: T.Scene) {
  const { face } = F;
  const bottom = F.lower[0];
  const path = soften(bowlPath(), 13);
  // its ends rise to the unit above
  const lip = ([x, z]: V2) => BOWL.lip + (x < BOWL.x0 + 5 || x > BOWL.x1 - 5 ? 33 * Math.max(0, Math.min(1, (path[1][1] + 6 - z) / 44)) : 0);
  const section = (h: number): V2[] => [[6, bottom + 8], [6, h - 2.4], [5.4, h - 0.8], [4, h], [2.2, h], [0.7, h - 0.7], [0, h - 2.4], [0, bottom + 13], [1.4, bottom + 7], [4.4, bottom + 3], [9, bottom + 0.8], [16, bottom]].reverse() as V2[];
  const rings = section(0).map(([o]) => beside(path, -o));
  p.add(s.frosted, skinOver(path.map((at, i) => section(lip(at)).map(([, y], k): V3 => [rings[k][i][0], y, rings[k][i][1]]))));
  const hole = new T.Path();
  const { drain } = BOWL;
  hole.absarc(drain.x, -drain.z, drain.r - 1, 0, Math.PI * 2, false);
  const base = polygon(beside(path, -15).map(([x, z]): V2 => [x, -z]));
  base.holes.push(hole);
  p.add(s.frosted, new T.ExtrudeGeometry(base, { depth: 3, bevelEnabled: false, curveSegments: 24 }).rotateX(-Math.PI / 2), 0, bottom, 0);
  // the floor, falling to the drain from all sides
  const rim = beside(path, -5);
  const reach = (a: number) => {
    const [dx, dz] = [Math.cos(a), Math.sin(a)];
    let best = dz < 0 ? (face - drain.z) / dz : 1e3;
    for (let i = 0; i + 1 < rim.length; i++) {
      const [ax, az] = [rim[i][0] - drain.x, rim[i][1] - drain.z], [ex, ez] = [rim[i + 1][0] - rim[i][0], rim[i + 1][1] - rim[i][1]];
      const det = dx * ez - dz * ex;
      if (Math.abs(det) < 1e-9) continue;
      const t = (ax * ez - az * ex) / det, u = (ax * dz - az * dx) / det;
      if (t > 0 && u >= 0 && u <= 1) best = Math.min(best, t);
    }
    return best;
  };
  p.add(s.black, loft(160, 6, (u, v) => {
    const a = -u * Math.PI * 2;
    const r = drain.r + (reach(a) - drain.r) * (1 - v);
    const x = drain.x + r * Math.cos(a), z = drain.z + r * Math.sin(a);
    return [x, bowlFloor(x, z), z];
  }));
  const collar = new T.LatheGeometry([[drain.r - 1, -10], [drain.r - 1, 0], [drain.r, 1], [drain.r + 2, 1], [drain.r + 3, 0]].map(([r, h]) => new T.Vector2(r, h)).reverse(), 48);
  p.add(s.chrome, collar, drain.x, bowlFloor(drain.x, drain.z), drain.z);
  const lid = new T.Mesh(new T.CylinderGeometry(drain.r - 1, drain.r - 1, 2, 40), s.black);
  lid.name = 'DECK.lid';
  lid.position.set(drain.x, bottom + 5, drain.z);
  scene.add(lid);

  // the back, and the mouth the balls come out of
  p.box(s.navy, BOWL.x0 + 1, BOWL.x1 - 1, bottom + 2, F.upper[0] + 1, face - 2, face + 3, 0.6);
  for (const [mat, grow, z] of [[s.chrome, 3, 5], [s.black, 0, 5.6]] as const) {
    const mouth = new T.Shape();
    roundedRect(mouth, drain.x - 27 - grow, bottom + 25 - grow, 54 + 2 * grow, 28 + 2 * grow, 9 + grow);
    p.slab(mat, mouth, face, face + z, 0.8, 12);
  }
  // the slide that opens the drain
  const z = front(0, F.lower[1]) + 5;
  p.box(s.gloss, drain.x - 34, drain.x + 34, bottom + 12, bottom + 24, z - 3, z + 1.2, 1);
  const slide = part(scene, 'DECK.slide', drain.x - 14, bottom + 18, z + 3, (q) => {
    q.box(s.black, -16, 16, -4.5, 4.5, -3, 3, 2);
    for (let i = 0; i < 5; i++) q.box(s.black, -11 + i * 5, -9.4 + i * 5, -3.5, 3.5, 2, 4, 0.6);
  });
  return { lid, slide };
}

/** the handle on its neck, turned a little to the right as the hand comes to it */
function buildHandle(scene: T.Scene, s: Stuff) {
  const { face } = F;
  const [hx, hy] = F.handle;
  const flange = parts(scene, 'DECK.flange');
  flange.turn(s.gloss, [[57, 0], [57, 3], [54, 6.5], [49, 8], [0, 8]], hx, hy, face - 1, 72);
  for (let i = 0; i < 4; i++) screw(flange, s, hx + 51.5 * Math.cos(((i + 0.5) * Math.PI) / 2), hy + 51.5 * Math.sin(((i + 0.5) * Math.PI) / 2), face + 5.2, 2.6);
  flange.mount();

  const stand = new T.Group();
  stand.name = 'HANDLE.stand';
  stand.position.set(hx - 4, hy, face + 4);
  stand.rotation.y = 0.18;
  scene.add(stand);
  const neck = parts(stand, 'HANDLE.neck');
  neck.turn(s.black, [[45, -8], [43, 6], [38, 16], [35.5, 28], [36, 40], [39.5, 47], [39.5, 50], [30, 50]], 0, 0, 0, 72);
  neck.turn(s.chrome, [[40.2, 44.6], [40.8, 46], [40.8, 48], [40.2, 49.4]], 0, 0, 0, 72);
  // the button that stops the balls while the hand stays on
  neck.mount();
  const stop = part(stand, 'HANDLE.stop', -36, -20, 38, (q) => q.add(s.gloss, new RoundedBoxGeometry(9, 20, 12, 4, 3.5).rotateZ(0.5)));
  const grip = new T.Group();
  grip.name = 'HANDLE';
  grip.position.z = 51;
  stand.add(grip);
  const g = parts(grip, 'HANDLE');
  g.turn(s.chrome, [[34, 0], [37.5, 0.6], [39.4, 3], [38.6, 7], [39.6, 11], [39.4, 16], [37.4, 19], [34, 20.4], [32.4, 19.4], [32, 16]], 0, 0, 0, 96);
  // where the fingers push
  for (const a of [96, 214, 332]) g.add(s.chrome, pin(0.8).translate(0, 36.5, 0).rotateZ((a * Math.PI) / 180 - Math.PI / 2), 0, 0, 9.5);
  g.mount();
  stand.add(dome());
  return { grip, stop };
}

/** the still cap of the handle: a compass rose under a clear dome */
function dome() {
  const rose = document.createElement('canvas');
  rose.width = rose.height = 256;
  const c = rose.getContext('2d')!;
  c.fillStyle = '#0a1734';
  c.fillRect(0, 0, 256, 256);
  c.translate(128, 128);
  c.strokeStyle = '#9fb0c4';
  for (let i = 0; i < 72; i++) {
    c.save();
    c.rotate((i * Math.PI) / 36);
    c.lineWidth = i % 6 ? 1.2 : 2.4;
    c.beginPath();
    c.moveTo(0, -112);
    c.lineTo(0, i % 6 ? -106 : -100);
    c.stroke();
    c.restore();
  }
  // the long points lie over the short ones
  for (const [step, from, r] of [[4, 1, 46], [4, 3, 46], [4, 2, 70], [4, 0, 98]]) for (let i = from; i < 16; i += step) {
    c.save();
    c.rotate((i * Math.PI) / 8);
    for (const k of [-1, 1]) {
      c.fillStyle = k > 0 ? '#e6ebf0' : '#5f6f86';
      c.beginPath();
      c.moveTo(0, -r);
      c.lineTo(k * 11, -14);
      c.lineTo(0, 0);
      c.fill();
    }
    c.restore();
  }
  c.lineWidth = 3;
  c.beginPath();
  c.arc(0, 0, 116, 0, 7);
  c.stroke();
  const map = new T.CanvasTexture(rose);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const mat = new T.MeshPhysicalMaterial({ map, roughness: 0.04, specularIntensity: 1 });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = 'varying vec3 vDome; varying vec3 vDomeEye; varying vec3 vDomeN;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vDome = position; vDomeN = normal; vDomeEye = (inverse(modelMatrix) * vec4(cameraPosition, 1.0)).xyz - position;');
    shader.fragmentShader = 'varying vec3 vDome; varying vec3 vDomeEye; varying vec3 vDomeN;\n' + shader.fragmentShader.replace('#include <map_fragment>', /* glsl */ `
      vec3 ray = refract(-normalize(vDomeEye), normalize(vDomeN), 0.67);
      vec2 rose = vDome.xy + ray.xy / max(0.3, -ray.z) * (vDome.z + 2.0);
      diffuseColor.rgb *= texture2D(map, rose / 64.0 + 0.5).rgb;`);
  };
  const cap = new T.LatheGeometry(Array.from({ length: 20 }, (_, i) => new T.Vector2(32 * Math.cos((i / 19) * Math.PI / 2), 19 * Math.sin((i / 19) * Math.PI / 2))), 64);
  cap.rotateX(Math.PI / 2);
  const still = new T.Mesh(calmed(cap), mat);
  still.name = 'HANDLE.cap';
  still.position.z = 51 + 15;
  return still;
}
