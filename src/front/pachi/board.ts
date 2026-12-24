import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BALL_R, type Board, TUNING, type Wall, type World } from '../../engine/pachi/physics.ts';
import { glazing } from '../finishes.ts';
import { calmCurves, PANE, patch, plating } from '../materials.ts';
import { FRAME as F } from './chassis.ts';
import { parts, polygon, screw, type Stuff } from './frame.ts';
import { type Behind, dice, glowMap, Ice, iceResin, Strip, type V2 } from './ice.ts';

/** px per mm of the print behind the nails */
const PRINT = 4;
const DEEP = TUNING.gap;
const MOST = 120;

/** what lies behind the clear board: the picture, and the shade the nails throw on it */
function print(board: Board, picture: CanvasImageSource | null) {
  const [w, h] = [2 * 217, 2 * 231];
  const c = document.createElement('canvas');
  c.width = w * PRINT;
  c.height = h * PRINT;
  const g = c.getContext('2d')!;
  if (picture) g.drawImage(picture, 0, 0, c.width, c.height);
  else {
    const sky = g.createLinearGradient(0, 0, 0, c.height);
    sky.addColorStop(0, '#0a1730');
    sky.addColorStop(0.5, '#0f2a4c');
    sky.addColorStop(1, '#0a1a34');
    g.fillStyle = sky;
    g.fillRect(0, 0, c.width, c.height);
    const rnd = dice(31);
    for (let i = 0; i < 700; i++) {
      const [x, y] = [rnd() * c.width, rnd() * c.height];
      const far = Math.min(1, Math.hypot(x / c.width - 0.5, y / c.height - 0.5) * 1.9);
      g.fillStyle = `hsla(${200 + rnd() * 22}, 60%, ${16 + rnd() * 34 * far}%, ${0.1 + 0.35 * far})`;
      g.beginPath();
      for (let k = 0; k < 3; k++) g.lineTo(x + (rnd() - 0.5) * 260, y + (rnd() - 0.5) * 260);
      g.fill();
    }
  }
  g.setTransform(PRINT, 0, 0, -PRINT, c.width / 2, c.height / 2);
  // the hall's light comes from above: a soft shade below every nail
  for (const n of board.nails) {
    const s = g.createLinearGradient(n.x, n.y, n.x, n.y - 13);
    s.addColorStop(0, 'rgba(0,4,14,0.55)');
    s.addColorStop(1, 'rgba(0,4,14,0)');
    g.fillStyle = s;
    g.beginPath();
    g.moveTo(n.x - 1.1, n.y);
    g.lineTo(n.x + 1.1, n.y);
    g.lineTo(n.x + 2.6, n.y - 13);
    g.lineTo(n.x - 2.6, n.y - 13);
    g.fill();
    g.fillStyle = 'rgba(0,4,14,0.5)';
    g.beginPath();
    g.arc(n.x, n.y, 1.9, 0, 7);
    g.fill();
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return { map, w, h };
}

const seg = (x0: number, y0: number, x1: number, y1: number, half: number, z0: number, z1: number) => {
  const len = Math.hypot(x1 - x0, y1 - y0);
  const g = new T.BoxGeometry(len + half, 2 * half, z1 - z0);
  g.rotateZ(Math.atan2(y1 - y0, x1 - x0));
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
};

export function buildBoard(scene: T.Scene, s: Stuff, board: Board, picture: CanvasImageSource | null) {
  const p = parts(scene, 'BOARD');
  const printed = print(board, picture);

  // --- the board: clear, with its picture at the back. One surface: the picture lies as deep as it looks
  const field = new T.Shape();
  field.absarc(0, F.high, F.opening, 0, Math.PI, false);
  field.absarc(0, -F.high, F.opening, Math.PI, Math.PI * 2, false);
  const { x0, x1, y0, y1, z: lcdZ } = F.lcd;
  // the hole the structure in the middle stands in
  const inner: V2[] = [[-133, 60], [-133, 100], [-112, 134], [-62, 158], [0, 166], [62, 158], [112, 134], [146, 82], [146, -20], [126, -29], [46, -50], [-46, -50], [-126, -29], [-133, 0]];
  field.holes.push(new T.Path(inner.map(([x, y]) => new T.Vector2(x, y))));
  const sheet = new T.ShapeGeometry(field, 64);
  const { position, uv } = sheet.attributes;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, position.getX(i) / printed.w + 0.5, position.getY(i) / printed.h + 0.5);
  const clear = new T.MeshPhysicalMaterial({ map: printed.map, emissiveMap: printed.map, emissive: '#ffffff', emissiveIntensity: 0.22, color: '#8d93a0', roughness: PANE, specularIntensity: 0.5 });
  const plane = new T.Mesh(sheet, clear);
  plane.name = 'BOARD.print';
  scene.add(plane);

  // --- rails: two steel strips on edge
  const steel = calmCurves(new T.MeshStandardMaterial({ color: '#c9ced6', metalness: 1, roughness: 0.24, side: T.DoubleSide }));
  for (const r of board.rails) {
    const a0 = Math.atan2(r.ay, r.ax);
    let a1 = Math.atan2(r.by, r.bx);
    if (a1 <= a0) a1 += Math.PI * 2;
    const out = r.r > 205 ? 1 : -1;
    const strip = new T.Shape();
    strip.absarc(0, 0, out > 0 ? r.r + 1.2 : r.r, a0, a1, false);
    strip.absarc(0, 0, out > 0 ? r.r : r.r - 1.2, a1, a0, true);
    p.add(steel, new T.ExtrudeGeometry(strip, { depth: DEEP - 1, bevelEnabled: false, curveSegments: 40 }), r.x, r.y, 0);
  }

  // --- everything of clear resin the balls touch
  const resin = calmCurves(new T.MeshPhysicalMaterial({ color: '#7fa2c4', roughness: 0.08, specularIntensity: 1, emissive: '#2f6db0', emissiveIntensity: 0.22, transparent: true, opacity: 0.62 }));
  const cover = calmCurves(new T.MeshPhysicalMaterial({ color: '#5f86ac', roughness: 0.06, specularIntensity: 1, transparent: true, opacity: 0.3, emissive: '#2f6db0', emissiveIntensity: 0.12 }));
  const doors = new Map<string, { mesh: T.Mesh; shut: number }>();
  const doorMat = calmCurves(new T.MeshStandardMaterial({ color: '#d6dbe3', metalness: 1, roughness: 0.18 }));
  const bars: T.BufferGeometry[] = [];
  for (const w of board.walls as Wall[]) {
    if (w.rail) {
      p.add(steel, seg(w.x0, w.y0, w.x1, w.y1, 0.6, 0, DEEP - 1), Math.sign(w.x0) * (Math.abs(w.x0) > 205 ? 0.6 : -0.6), 0, 0);
      continue;
    }
    if (w.door) {
      const mesh = new T.Mesh(seg(w.x0, w.y0, w.x1, w.y1, 1.2, 0, DEEP - 2), doorMat);
      mesh.name = `DOOR.${w.door}`;
      scene.add(mesh);
      doors.set(w.door, { mesh, shut: 1 });
      continue;
    }
    if (w.flap) {
      p.add(steel, seg(w.x0, w.y0, w.x1, w.y1, 0.4, 0, DEEP - 3), 0, 0, 0);
      continue;
    }
    bars.push(seg(w.x0, w.y0, w.x1, w.y1, 0.9, 0, DEEP - 1.5));
  }
  const walls = new T.Mesh(mergeGeometries(bars), resin);
  walls.name = 'BOARD.walls';
  walls.renderOrder = 2;
  scene.add(walls);

  // --- mouths: a dark throat, a lamp behind frosted ice, a clear front
  const amber = new T.MeshStandardMaterial({ color: '#3a1202', roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 1.1 });
  const white = new T.MeshStandardMaterial({ color: '#0c2840', roughness: 0.3, emissive: '#ffffff', emissiveIntensity: 0.9 });
  for (const [lamp, edge, core] of [[amber, 'vec3(1.0, 0.13, 0.008)', 'vec3(1.0, 0.6, 0.18)'], [white, 'vec3(0.02, 0.2, 0.7)', 'vec3(0.5, 0.85, 1.0)']] as const) patch(lamp, `lamp${edge}`, [['emissivemap_fragment', `
    // a small domed lens: its LED shows in the middle
    float facing = saturate(dot(normalize(vNormal), normalize(vViewPosition)));
    totalEmissiveRadiance *= mix(${edge}, ${core}, pow(facing, 14.0)) * (0.2 + 1.1 * pow(facing, 4.0));
  `]]);
  /** a domed lens, w by h */
  const bulb = (mat: T.Material, x: number, y: number, z: number, w: number, h: number) => {
    const g = new T.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
    g.rotateX(Math.PI / 2);
    g.scale(w / 2, h / 2, 3.5);
    g.computeVertexNormals();
    p.add(mat, g, x, y, z);
  };
  const dark = new T.MeshBasicMaterial({ color: '#050b18' });
  for (const m of board.mouths) {
    const mid = (m.x0 + m.x1) / 2, half = (m.x1 - m.x0) / 2;
    if (m.id === 'out') {
      p.box(dark, m.x0, m.x1, m.y - 6, m.y + 5, 0.2, 0.8, 0.2);
      continue;
    }
    if (m.id === 'gate') {
      // a gate the balls only pass: two posts and a lamp
      p.box(s.chrome, m.x0 - 3.4, m.x0, m.y - 9, m.y + 9, 0, DEEP - 1, 1);
      p.box(s.chrome, m.x1, m.x1 + 3.4, m.y - 9, m.y + 9, 0, DEEP - 1, 1);
      bulb(white, mid, m.y, 0.3, 9, 9);
      continue;
    }
    const lamp = m.id === 'heso' ? amber : m.id === 'side' ? white : amber;
    const deep = m.id === 'heso' ? 26 : m.id === 'side' ? 18 : 12;
    if (m.id === 'heso' || m.id === 'side') {
      p.box(dark, m.x0, m.x1, m.y - deep + 4, m.y + 1, 0.2, 1, 0.2);
      // a cut block of ice carries the cup; its lamp glows under the throat
      const d = m.id === 'heso' ? 1 : 0.72;
      bulb(lamp, mid, m.y - deep + 0.5, DEEP - 2, 15 * d, 13 * d);
      const face = polygon([[mid - half - 3, m.y - 4], [mid - half - 5 * d, m.y - deep + 4], [mid - 6 * d, m.y - deep - 9 * d], [mid + 6 * d, m.y - deep - 9 * d], [mid + half + 5 * d, m.y - deep + 4], [mid + half + 3, m.y - 4], [mid + half - 1, m.y - 9], [mid, m.y - 11], [mid - half + 1, m.y - 9]]);
      const front = new T.Mesh(new T.ExtrudeGeometry(face, { depth: 2, bevelThickness: 1.2, bevelSize: 1.2, bevelOffset: -1.2, bevelSegments: 1 }), cover);
      front.position.z = DEEP - 3.6;
      front.renderOrder = 3;
      front.name = `MOUTH.${m.id}`;
      scene.add(front);
      for (const k of [-1, 1]) screw(p, s, mid + k * (half + 1), m.y - deep + 4, DEEP - 1, 1.6);
    } else {
      const door = board.walls.find((w) => w.door === m.door)!;
      const tilt = (door.y1 - door.y0) / (door.x1 - door.x0);
      // the housing under a door that slides away: lamps along it, a clear front with screws
      const at = (x: number) => door.y0 + (x - door.x0) * tilt;
      const [l, r] = [Math.min(door.x0, door.x1) - 4, Math.max(door.x0, door.x1) + 4];
      p.slab(dark, polygon([[l + 4, at(l + 4) - 9], [r - 4, at(r - 4) - 9], [r - 4, at(r - 4)], [l + 4, at(l + 4)]]), 0.1, 0.9, 0.2);
      const n = Math.max(2, Math.round((r - l) / 12));
      for (let i = 0; i < n; i++) {
        const x = l + ((i + 0.5) / n) * (r - l);
        bulb(lamp, x, at(x) - 12, DEEP - 2, 7.4, 6);
      }
      const front = new T.Mesh(new T.ExtrudeGeometry(polygon([[l, at(l) - 4], [l, at(l) - 18], [r, at(r) - 18], [r, at(r) - 4]]), { depth: 1.4, bevelThickness: 0.8, bevelSize: 0.8, bevelOffset: -0.8, bevelSegments: 1 }), cover);
      front.position.z = DEEP - 3;
      front.renderOrder = 3;
      front.name = `MOUTH.${m.id}`;
      scene.add(front);
      for (const x of [l + 3.5, r - 3.5]) screw(p, s, x, at(x) - 14.5, DEEP - 1, 1.6);
    }
  }

  // --- the structure in the middle: the LCD deep behind it, a tunnel to it, broken ice round the window
  const tunnel = polygon(inner);
  tunnel.holes.push(new T.Path([[x0, y0], [x0, y1], [x1, y1], [x1, y0]].map(([x, y]) => new T.Vector2(x, y))));
  p.slab(s.gloss, tunnel, lcdZ - 6, lcdZ + 6, 1, 4);
  for (const [a, b] of inner.map((q, i) => [q, inner[(i + 1) % inner.length]] as const)) p.add(s.black, seg(a[0], a[1], b[0], b[1], 1, lcdZ, 0), 0, 0, 0);

  const rect = new T.Vector4(-160, -62, 320, 242);
  const strip = new Strip(48);
  strip.set((at, c) => c.setRGB(0.02 + 0.05 * at, 0.2 + 0.1 * Math.sin(at * 9), 0.75));
  const around: V2[] = [[-60, 146], [0, 154], [60, 146], [106, 126], [137, 82], [137, -14]];
  const boards = document.createElement('canvas');
  boards.width = 640;
  boards.height = 484;
  {
    const g = boards.getContext('2d')!;
    g.fillStyle = '#707c8b';
    g.fillRect(0, 0, 640, 484);
    const rnd = dice(5);
    for (let i = 0; i < 120; i++) {
      g.fillStyle = rnd() < 0.5 ? '#3a4350' : '#d5dde6';
      g.fillRect(rnd() * 640, rnd() * 484, rnd() < 0.5 ? 3 : 24, rnd() < 0.5 ? 3 : 18);
    }
  }
  const under = new T.CanvasTexture(boards);
  under.colorSpace = T.SRGBColorSpace;
  const behind: Behind = { under, glow: glowMap(rect, [around, [[-60, 146], [-106, 126], [-130, 96]], [[-122, -36], [-46, -46], [46, -46], [122, -36]]], 12), strip: strip.map, rect, z: -14 };
  const iceMat = iceResin(behind);
  const ice = new Ice(733);
  const rnd = ice.random;
  const within: V2[] = [[-126, 92], [-112, 112], [-84, 122], [-50, 128], [-18, 126], [16, 129], [48, 126], [80, 122], [106, 114], [122, 92], [127, 66], [128, 38], [127, 10], [125, -20]];
  const out: V2[] = [[-147, 86], [-130, 114], [-102, 143], [-62, 162], [-22, 168], [18, 169], [60, 163], [96, 147], [122, 128], [141, 96], [148, 68], [148, 38], [148, 8], [147, -19]];
  ice.crust(within.map(([x, y]): V2 => [x + (rnd() - 0.5) * 6, y + (rnd() - 0.5) * 6]), out, 3, (_x, _y, across, random) => (across === 1 ? 7 : across === 0 ? 3 : 7 + 9 * random()), -14);
  for (const [x, y, dx, dy, r] of [[-112, 118, 9, -24, 7], [-88, 128, 5, -25, 7], [96, 130, -8, -28, 8], [116, 108, -14, -26, 8], [136, 66, -11, -34, 7], [137, 20, -9, -32, 7]]) ice.shard([x, y, 4], [x + dx, y + dy, 9], r, 5, 0.7);
  const crust = new T.Mesh(ice.geometry(), iceMat);
  crust.name = 'CENTRE.ice';
  scene.add(crust);
  // under the window: the wall behind the stage the balls roll on
  const low = new Ice(9127);
  const a: V2[] = [], b: V2[] = [];
  for (let i = 0; i <= 13; i++) {
    const x = -130 + (i * 260) / 13;
    const floor = -52 + Math.max(0, Math.abs(x) - 46) * 0.26;
    a.push([x, floor]);
    b.push([x, Math.max(-29, floor + 3) + (i % 13 ? low.random() * 9 : 4)]);
  }
  low.crust(b, a, 2, (_x, _y, across, random) => (across === 1 ? -2 : -7 + 5 * random()), -30);
  const stage = new T.Mesh(low.geometry(), iceMat);
  stage.name = 'CENTRE.stage';
  scene.add(stage);

  // the great crystal over the window: split, it shows the lamp in its heart (its movement comes with the big hits)
  const heart = new T.Vector4(-90, 60, 180, 130);
  const ember = new Strip(4);
  ember.set((_at, c) => c.setRGB(1.0, 0.26, 0.02));
  const spine: V2[][] = [[[0, 128], [0, 129]], [[-9, 120], [9, 137]], [[-9, 137], [9, 120]], [[0, 114], [0, 148]]];
  const grey = document.createElement('canvas');
  grey.width = grey.height = 8;
  grey.getContext('2d')!.fillStyle = '#93a5ba';
  grey.getContext('2d')!.fillRect(0, 0, 8, 8);
  const plain = new T.CanvasTexture(grey);
  plain.colorSpace = T.SRGBColorSpace;
  const crystalMat = iceResin({ under: plain, glow: glowMap(heart, spine, 6, 1, 8), strip: ember.map, rect: heart, z: -8, cold: new T.Color(0.09, 0.25, 0.46) });
  const crystal = new T.Group();
  crystal.name = 'CRYSTAL';
  for (const k of [-1, 1]) {
    const c = new Ice(k > 0 ? 3301 : 6607);
    // arms like a broken star, long to the side and down
    for (const [deg, len, r] of [[6, 92, 15], [30, 66, 14], [66, 42, 13], [-20, 74, 14], [-50, 52, 13], [-80, 56, 12]]) {
      const t = ((deg + (c.random() - 0.5) * 8) * Math.PI) / 180;
      c.shard([5 * Math.cos(t), 128 + 5 * Math.sin(t), 4], [len * Math.cos(t), 128 + len * Math.sin(t), 7], r, 6, 0.75);
      const u = t + 0.5 * (c.random() < 0.5 ? 1 : -1);
      c.shard([len * 0.35 * Math.cos(t), 128 + len * 0.35 * Math.sin(t), 6], [len * 0.35 * Math.cos(t) + 24 * Math.cos(u), 128 + len * 0.35 * Math.sin(t) + 24 * Math.sin(u), 10], 6, 5, 0.7);
    }
    if (k > 0) c.shard([0, 126, 6], [1, 129, 21], 17, 7, 0.95);
    const half = new T.Mesh(c.geometry(k < 0), crystalMat);
    half.name = `CRYSTAL.${k}`;
    crystal.add(half);
  }
  scene.add(crystal);
  // the rods it will slide on
  for (const y of [121, 133]) for (const k of [-1, 1]) {
    const rod = new T.CylinderGeometry(1.8, 1.8, 74, 16);
    rod.rotateZ(Math.PI / 2);
    p.add(s.chrome, rod, k * 78, y, -10);
  }

  // --- the windmill
  const wheelMat = calmCurves(new T.MeshPhysicalMaterial({ color: '#b8d4ee', roughness: 0.1, specularIntensity: 1, emissive: '#2a6fb8', emissiveIntensity: 0.25 }));
  const wheels = board.wheels.map((w, i) => {
    const g = new T.Group();
    g.name = `WHEEL.${i}`;
    g.position.set(w.x, w.y, 0);
    const vane = [];
    for (let k = 0; k < w.vanes; k++) {
      const shape = new T.Shape();
      shape.moveTo(1, -0.7).lineTo(w.r - 3.4, -0.8).quadraticCurveTo(w.r, -1.2, w.r, 0).quadraticCurveTo(w.r, 1.2, w.r - 3.4, 0.8).lineTo(1, 0.7);
      const v = new T.ExtrudeGeometry(shape, { depth: 10, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 1 });
      v.rotateZ((k * Math.PI * 2) / w.vanes);
      vane.push(v.translate(0, 0, 4));
    }
    g.add(new T.Mesh(mergeGeometries(vane), wheelMat));
    const hub = parts(g, 'HUB');
    hub.turn(s.chrome, [[w.hub + 1.4, 3], [w.hub + 1.4, 15], [w.hub, 16.2], [0, 16.8]], 0, 0, 0, 24);
    hub.mount();
    scene.add(g);
    return g;
  });
  p.mount();

  // --- nails: brass, a mushroom head, driven a little upwards
  const nail = new T.LatheGeometry([[0, 17.6], [1.1, 17.4], [1.9, 16.8], [2.25, 15.9], [2.1, 15.3], [0.95, 14.9], [0.95, 0]].reverse().map(([r, h]) => new T.Vector2(r, h)), 20);
  nail.rotateX(Math.PI / 2);
  const brass = calmCurves(new T.MeshStandardMaterial({ color: '#e2b85c', metalness: 1, roughness: 0.17 }));
  const nails = new T.InstancedMesh(nail, brass, board.nails.length);
  nails.name = 'BOARD.nails';
  const mat = new T.Matrix4();
  const lean = new T.Matrix4().makeRotationX(-Math.atan(TUNING.lift));
  board.nails.forEach((n, i) => nails.setMatrixAt(i, mat.makeTranslation(n.x, n.y, 0).multiply(lean)));
  nails.computeBoundingSphere();
  scene.add(nails);

  // --- balls, with a soft shade on the board under each
  const chrome = plating();
  const balls = new T.InstancedMesh(new T.SphereGeometry(BALL_R, 32, 20), chrome, MOST);
  balls.name = 'BALLS';
  balls.count = 0;
  balls.frustumCulled = false;
  const shadeMat = new T.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 vAt; void main() { gl_FragColor = vec4(0.0, 0.01, 0.04, 0.62 * (1.0 - smoothstep(0.25, 1.0, length(vAt)))); }',
  });
  const shades = new T.InstancedMesh(new T.PlaneGeometry(1, 1), shadeMat, MOST);
  shades.name = 'BALLS.shade';
  shades.count = 0;
  shades.frustumCulled = false;
  scene.add(shades, balls);

  // --- the picture, and the glass before it all
  const screen = document.createElement('canvas');
  screen.width = 1040;
  screen.height = 640;
  idle(screen);
  const shown = new T.CanvasTexture(screen);
  shown.colorSpace = T.SRGBColorSpace;
  const lcd = new T.Mesh(new T.PlaneGeometry(x1 - x0, y1 - y0), new T.MeshBasicMaterial({ map: shown, toneMapped: false }));
  lcd.name = 'LCD';
  lcd.position.set((x0 + x1) / 2, (y0 + y1) / 2, lcdZ + 6.2);
  scene.add(lcd);
  const glass = new T.Shape();
  glass.absarc(0, F.high, F.opening, 0, Math.PI, false);
  glass.absarc(0, -F.high, F.opening, Math.PI, Math.PI * 2, false);
  const pane = new T.Mesh(new T.ShapeGeometry(glass, 48), glazing(1.5));
  pane.name = 'GLASS';
  pane.position.z = F.glass;
  pane.renderOrder = 10;
  scene.add(pane);

  const place = (world: World, open: Set<string>, ms: number) => {
    const n = Math.min(MOST, world.balls.length);
    for (let i = 0; i < n; i++) {
      const b = world.balls[i];
      balls.setMatrixAt(i, mat.makeTranslation(b.x, b.y, b.z));
      const size = 15 + b.z * 0.5;
      shades.setMatrixAt(i, mat.makeScale(size, size, 1).setPosition(b.x, b.y - b.z * 0.35, 0.35));
    }
    balls.count = shades.count = n;
    balls.instanceMatrix.needsUpdate = shades.instanceMatrix.needsUpdate = true;
    world.spins.forEach(({ cx, cy }, i) => (wheels[i].rotation.z = Math.atan2(cy, cx)));
    for (const [id, d] of doors) {
      // a door slides back into the board in about 40 ms (provisional)
      d.shut += Math.sign((open.has(id) ? 0 : 1) - d.shut) * Math.min(Math.abs((open.has(id) ? 0 : 1) - d.shut), ms / 40);
      d.mesh.position.z = -(1 - d.shut) * DEEP;
    }
  };
  return { place, balls, nails, crystal, strip, ember, moving: [balls, shades, nails, ...wheels, ...[...doors.values()].map((d) => d.mesh)] as T.Object3D[] };
}

/** a quiet sea at night, until the LCD's own scenes are made (stage 4, step 4) */
function idle(c: HTMLCanvasElement) {
  const g = c.getContext('2d')!;
  const { width: w, height: h } = c;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#030a1c');
  sky.addColorStop(0.55, '#0c2a4e');
  sky.addColorStop(0.56, '#061529');
  sky.addColorStop(1, '#020812');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (let x = 0; x < w; x += 2) {
    const y = h * (0.3 + 0.07 * Math.sin(x / 130) + 0.04 * Math.sin(x / 47 + 1));
    const ray = g.createLinearGradient(0, y - 120, 0, y + 24);
    ray.addColorStop(0, 'rgba(20,120,110,0)');
    ray.addColorStop(0.85, `rgba(40,200,140,${0.14 + 0.08 * Math.sin(x / 19) * Math.sin(x / 61)})`);
    ray.addColorStop(1, 'rgba(40,200,140,0)');
    g.fillStyle = ray;
    g.fillRect(x, y - 120, 2, 144);
  }
}
