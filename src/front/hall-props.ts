import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HallLook } from './hall.ts';

/**
 * What stands about in a hall besides the machines: stools, medal boxes, cups and ashtrays, cards, banners,
 * and what hangs from the ceiling. Shapes common to halls everywhere, with no maker's or shop's marks.
 * Millimetres on the cabinet's axes.
 */
export interface Bay {
  pitch: number;
  width: number;
  last: number;
  top: number;
  bottom: number;
  floorY: number;
  ceilingY: number;
  /** where cups and bottles stand on the ledge, from the machine's side and out of its front */
  cup: { x: number; z: number };
  banner: string;
}

/** nothing in the hall moves: one mesh for each material */
export function merge(room: T.Object3D) {
  room.updateMatrixWorld();
  const parts = new Map<T.Material, T.Mesh[]>();
  room.traverse((o) => {
    if (o instanceof T.Mesh && !(o instanceof T.InstancedMesh)) parts.set(o.material as T.Material, [...(parts.get(o.material as T.Material) ?? []), o]);
  });
  for (const [material, list] of parts) {
    const geometry = mergeGeometries(list.map((m) => ((m.geometry as T.BufferGeometry).index ? (m.geometry as T.BufferGeometry).toNonIndexed() : (m.geometry as T.BufferGeometry).clone()).applyMatrix4(m.matrixWorld)))!;
    for (const m of list) m.removeFromParent();
    room.add(new T.Mesh(geometry, material));
  }
}

const picture = (w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D) => void) => {
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(w * px), height: Math.round(h * px) });
  const g = c.getContext('2d')!;
  g.scale(px, px);
  draw(g);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
};
const text = (g: CanvasRenderingContext2D, words: string, x: number, y: number, size: number, color: string) => {
  g.font = `700 ${size}px sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = color;
  g.fillText(words, x, y);
};

/** a rounded slab bent round the sitter's back: `curve` is how far its sides come forward */
function bent(w: number, h: number, d: number, r: number, curve: number, lean: number) {
  const g = new RoundedBoxGeometry(w, h, d, 4, r);
  // the faces of the box have no points inside: a plain box with many gives the bend its shape
  const grid = new T.BoxGeometry(w, h, d, 16, 12, 1);
  const p = grid.attributes.position;
  const v = new T.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // round the outline: pull the corners in
    const [u, t] = [(2 * v.x) / w, (2 * v.y) / h];
    const k = Math.max(0, Math.hypot(Math.max(0, Math.abs(u) - 1 + (2 * r) / w) / ((2 * r) / w), Math.max(0, Math.abs(t) - 1 + (2 * r) / h) / ((2 * r) / h)) - 1);
    v.x -= Math.sign(v.x) * k * r * 0.72;
    v.y -= Math.sign(v.y) * k * r * 0.72;
    v.z += -curve * u * u + lean * (v.y + h / 2);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.dispose();
  grid.computeVertexNormals();
  return grid;
}

/** One stool facing the machine; its middle is 610 mm before the machine's front, the floor is y = 0. */
export function stool(look: HallLook): T.Group {
  const s = new T.Group();
  const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    s.add(mesh);
    return mesh;
  };
  const leather = new T.MeshPhysicalMaterial({ color: '#17171b', roughness: 0.46, sheen: 0.3, sheenRoughness: 0.5 });
  const pad = new T.MeshPhysicalMaterial({ color: look.seat, roughness: 0.7 });
  const shell = new T.MeshPhysicalMaterial({ color: '#101013', roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.2, side: T.DoubleSide });
  const steel = new T.MeshPhysicalMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.2 });
  const seat = 520;
  // seat: a deep cushion with a welt round it, on a pan
  add(new RoundedBoxGeometry(410, 74, 390, 6, 34), leather, 0, seat, 610);
  add(new RoundedBoxGeometry(414, 9, 394, 3, 4), pad, 0, seat - 8, 610);
  add(new RoundedBoxGeometry(350, 26, 330, 3, 10), shell, 0, seat - 46, 610);
  // back: padded inside, a shell with a coloured inset and a pocket outside
  add(bent(400, 380, 26, 80, 62, 0.16), shell, 0, seat + 250, 812);
  add(bent(350, 320, 30, 70, 52, 0.16), leather, 0, seat + 252, 790);
  add(bent(300, 236, 6, 50, 40, 0.16), pad, 0, seat + 276, 848);
  add(bent(250, 104, 34, 18, 26, 0.12), new T.MeshPhysicalMaterial({ color: '#b9b7a4', roughness: 0.6 }), 0, seat + 118, 822);
  for (const x of [-120, 120]) add(new RoundedBoxGeometry(34, 14, 210, 2, 5), steel, x, seat - 56, 720).rotation.x = -0.12;
  for (const x of [-120, 120]) add(new RoundedBoxGeometry(34, 120, 14, 2, 5), steel, x, seat + 6, 818).rotation.x = 0.1;
  // post, foot ring on three spokes, and the plate on the floor
  add(new T.CylinderGeometry(34, 34, seat - 60, 28), steel, 0, (seat - 60) / 2, 610);
  add(new T.CylinderGeometry(46, 52, 60, 28), shell, 0, seat - 86, 610);
  const ring = add(new T.TorusGeometry(178, 10, 10, 44), steel, 0, 196, 610);
  ring.rotation.x = Math.PI / 2;
  for (let i = 0; i < 3; i++) {
    const spoke = add(new T.CylinderGeometry(7, 7, 150, 10), steel, 0, 196, 610);
    const a = (i * 2 * Math.PI) / 3 + 0.5;
    spoke.position.x += Math.cos(a) * 105;
    spoke.position.z += Math.sin(a) * 105;
    spoke.rotation.set(Math.PI / 2, 0, a - Math.PI / 2, 'YXZ');
    spoke.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), new T.Vector3(Math.cos(a), 0, Math.sin(a)));
  }
  const turned = (points: number[][]) => add(new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), 56), steel, 0, 0, 610);
  turned([[168, 0], [170, 2], [169, 5], [150, 9], [90, 15], [54, 22], [42, 32], [37, 44], [34, 46]]); // spun cover of the base
  turned([[34, 180], [41, 181], [42, 184], [42, 208], [41, 211], [34, 212]]); // clamp of the foot ring
  // seams of the cover, sunk between two rows of stitches
  const thread = new T.MeshPhysicalMaterial({ color: '#4a4a52', roughness: 0.8 });
  for (const x of [-92, 92]) {
    add(new RoundedBoxGeometry(2.4, 2, 300, 1, 0.9), shell, x, seat + 36.6, 610);
    for (const d of [-5, 5]) for (let i = -16; i <= 16; i++) add(new T.BoxGeometry(0.9, 0.9, 5.4), thread, x + d, seat + 37.1, 610 + i * 9);
  }
  const head = new T.CylinderGeometry(8, 9, 5, 6);
  for (const x of [-120, 120]) for (const y of [-34, 34]) add(head, steel, x, seat + 6 + y, 828).rotation.x = Math.PI / 2 + 0.1;
  return s;
}

/** everything that never moves and never gets in the way of the camera */
export function props(room: T.Scene, look: HallLook, b: Bay) {
  const { pitch, width, last, top, bottom, floorY, ceilingY, cup: at } = b;
  const put = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    room.add(mesh);
    return mesh;
  };
  const steel = new T.MeshPhysicalMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.24 });
  const white = new T.MeshPhysicalMaterial({ color: '#aeada7', roughness: 0.6 });
  const dark = new T.MeshPhysicalMaterial({ color: '#121216', roughness: 0.45 });
  const glow = (color: string, k: number) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k) });

  /** turned shapes: pairs of radius and height, corners rounded by the smooth normals of close points */
  const turned = (points: number[][], m: T.Material, x: number, y: number, z: number, around = 48) => put(new T.LatheGeometry(points.map(([r, h]) => new T.Vector2(r, h)), around), m, x, y, z);
  // where a thing touches what it stands on no light gets in
  const contact = new T.MeshBasicMaterial({ color: '#000000', transparent: true, depthWrite: false, alphaMap: picture(64, 64, 1, (g) => {
    const p = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    for (const [at, c] of [[0, '#fff'], [0.55, '#e0e0e0'], [0.72, '#6a6a6a'], [1, '#000']] as const) p.addColorStop(at, c);
    g.fillStyle = p;
    g.fillRect(0, 0, 64, 64);
  }) });
  contact.alphaMap!.colorSpace = T.NoColorSpace;
  const touch = (x: number, y: number, z: number, w: number, d: number) => {
    const o = put(new T.PlaneGeometry(w, d), contact, x, y + 0.6, z);
    o.rotation.x = -Math.PI / 2;
  };
  const both = steel.clone();
  both.side = T.DoubleSide;

  // --- on the ledge, in the gaps between machines
  const ash = (x: number) => {
    const y = bottom;
    // pressed steel: a foot, a wall that leans out, a rolled lip, and the inside with its raised middle
    turned([[0, 0], [31, 0], [33, 2], [35, 8], [39, 25], [40.5, 27], [42.5, 27.4], [43.6, 26], [43, 24.4]], both, x, y, 16, 64);
    turned([[38.4, 25.4], [34, 8], [31, 4.4], [16, 4], [13, 6.4], [0, 7]], both, x, y, 16, 64);
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + 0.4;
      // rests: short troughs across the lip
      put(new T.CylinderGeometry(4.6, 4.6, 14, 14, 1, true, 0, Math.PI).rotateZ(-Math.PI / 2), both, x + Math.cos(a) * 39.5, y + 28.6, 16 + Math.sin(a) * 39.5).rotation.y = -a;
    }
    touch(x, y, 16, 104, 104);
  };
  const paper = new T.MeshPhysicalMaterial({ map: picture(240, 92, 5, (g) => {
    g.fillStyle = '#efece4';
    g.fillRect(0, 0, 240, 92);
    // fibres, and the seam where the sheet is glued
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(90,74,50,${0.03 + ((i * 37) % 7) / 160})`;
      g.fillRect((i * 97.3) % 240, (i * 41.7) % 92, 1.6, 0.25);
    }
    g.fillStyle = 'rgba(70,58,40,0.28)';
    g.fillRect(3, 0, 0.5, 92);
    g.fillStyle = look.seat;
    g.fillRect(0, 34, 240, 26);
    g.fillRect(0, 64, 240, 1.6);
    g.fillRect(0, 28.4, 240, 1.6);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 12; i++) {
      g.beginPath();
      for (let j = 0; j < 10; j++) g.lineTo(i * 20 + 10 + (j % 2 ? 3 : 7) * Math.sin((j * Math.PI) / 5), 47 - (j % 2 ? 3 : 7) * Math.cos((j * Math.PI) / 5));
      g.fill();
    }
  }), roughness: 0.78 });
  paper.color.setScalar(0.62);
  const lid = new T.MeshPhysicalMaterial({ color: '#a9a8a2', roughness: 0.3, clearcoat: 0.3 });
  const cup = (x: number) => {
    const [y, z] = [bottom, at.z];
    // the wall stands on its rolled foot, the bottom sits a little higher
    const wall = turned([[25, 0], [26.4, 0.6], [26.8, 3], [35.4, 84]], paper, x, y, z, 64).geometry;
    // a lathe spreads the print by points, not by height
    for (let i = 0; i < wall.attributes.uv.count; i++) wall.attributes.uv.setY(i, wall.attributes.position.getY(i) / 84);
    turned([[24.8, 0.4], [24.4, 6], [0, 6]], white, x, y, z);
    // lid: skirt with its bead, a groove, the raised wall and the sunken top
    turned([[35.2, 80], [37.6, 80.4], [38.6, 82], [38.2, 84.4], [39.4, 86], [39.2, 88.6], [37.6, 89.6], [35.4, 88.8], [34.6, 90], [34, 97.4], [32.6, 99], [30.8, 98.4], [29.8, 95.4], [28.6, 94.6], [0, 95]], lid, x, y, z, 64);
    put(new RoundedBoxGeometry(11, 0.8, 5, 2, 0.4), dark, x + 4, y + 95.3, z + 22);
    put(new T.CylinderGeometry(1.4, 1.4, 0.6, 12), dark, x - 6, y + 95.2, z - 16);
    touch(x, y, z, 74, 74);
  };
  const film = new T.MeshPhysicalMaterial({ color: '#0c1214', roughness: 0.05, transparent: true, opacity: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });
  const tea = new T.MeshPhysicalMaterial({ color: '#6a3305', roughness: 0.1, clearcoat: 1, clearcoatRoughness: 0.05 });
  const bottle = (x: number) => {
    const [y, z] = [bottom, at.z];
    const wall: number[][] = [[0, 5], [16, 3], [24, 0], [28, 1], [31.4, 6]];
    // ribs below the label, a waist, and the shoulder
    for (let h = 10; h <= 74; h += 2) wall.push([31.6 - 1.7 * Math.pow(Math.sin(((h - 10) * Math.PI) / 16), 2), h]);
    wall.push([32, 78], [32, 132]);
    for (let h = 134; h <= 176; h += 3) wall.push([32 - 19 * Math.pow((h - 132) / 46, 1.7), h]);
    wall.push([12.6, 180], [12.4, 184], [16, 185], [16, 187], [12.4, 188], [12.2, 204]);
    turned(wall, film, x, y, z, 56);
    turned([...wall.filter(([, h]) => h < 158).map(([r, h]) => [Math.max(0, r - 1.1), h + 1]), [0, 158]], tea, x, y, z, 48);
    put(new T.CylinderGeometry(32.5, 32.5, 53, 56, 1, true), paper, x, y + 105, z);
    // cap with its grip, on the ring that stays behind when it is opened
    const cap = new T.Shape();
    for (let i = 0; i < 120; i++) {
      const r = 14.6 + (i % 2 ? 0.55 : 0);
      cap.lineTo(r * Math.cos((i * Math.PI) / 60), r * Math.sin((i * Math.PI) / 60));
    }
    const top = put(new T.ExtrudeGeometry(cap, { depth: 12, bevelSize: 0.9, bevelThickness: 0.9, bevelSegments: 2 }), white, x, y + 193, z);
    top.rotation.x = -Math.PI / 2;
    put(new T.CylinderGeometry(14.8, 14.8, 2.6, 48), white, x, y + 190, z);
    touch(x, y, z, 88, 88);
  };

  // --- medal boxes: walls that lean out so that they stack, a rolled rim, ribs, and holes to grip
  const plastic = new T.MeshPhysicalMaterial({ color: look.box, roughness: 0.34, clearcoat: 0.35, clearcoatRoughness: 0.2, side: T.DoubleSide });
  const end = (w: number, h: number, grip: boolean) => {
    const o = new T.Shape();
    o.moveTo(-w / 2 + 8, 0).lineTo(w / 2 - 8, 0).lineTo(w / 2, h).lineTo(-w / 2, h).closePath();
    if (grip) {
      const hole = new T.Path();
      hole.absarc(-24, h - 24, 9, Math.PI / 2, -Math.PI / 2, false);
      hole.absarc(24, h - 24, 9, -Math.PI / 2, Math.PI / 2, false);
      o.holes.push(hole);
    }
    return new T.ExtrudeGeometry(o, { depth: 3, bevelSize: 0.5, bevelThickness: 0.5, bevelSegments: 1 });
  };
  const [wide, narrow] = [end(300, 84, false), end(172, 84, true)];
  const coin = new T.CylinderGeometry(12.5, 12.5, 1.6, 20);
  const made = new Map<boolean, T.Group>();
  const box = (full: boolean) => {
    const t = new T.Group();
    const part = (g: T.BufferGeometry, px: number, py: number, pz: number, ry = 0, lean = 0) => {
      const m = new T.Mesh(g, plastic);
      m.position.set(px, py, pz);
      m.rotation.set(lean, ry, 0, 'YXZ');
      t.add(m);
      return m;
    };
    part(new RoundedBoxGeometry(286, 5, 158, 2, 2), 0, 2.5, 0);
    for (const s of [-1, 1]) {
      part(wide, 0, 1, s * 78, s > 0 ? 0 : Math.PI, 0.09);
      part(narrow, s * 142, 1, 0, (s * Math.PI) / 2, 0.09);
      part(new RoundedBoxGeometry(320, 8, 11, 3, 3.6), 0, 84, s * 89);
      part(new RoundedBoxGeometry(11, 8, 188, 3, 3.6), s * 154, 84, 0);
      for (let i = -3; i <= 3; i++) part(new RoundedBoxGeometry(4, 72, 4, 2, 1.4), i * 42, 40, s * 85, 0, s * 0.09);
    }
    if (full)
      for (let i = 0; i < 260; i++) {
        // a heap: highest in the middle, every medal lying its own way
        const [u, v] = [((i * 0.6180339) % 1) * 2 - 1, ((i * 0.7548776) % 1) * 2 - 1];
        const m = new T.Mesh(coin, steel);
        m.position.set(u * 126, 58 + 34 * (1 - u * u) * (1 - v * v) + (i % 5), v * 66);
        m.rotation.set(Math.sin(i * 1.7) * 0.7 + v * 0.3, i, Math.cos(i * 2.3) * 0.7 - u * 0.2);
        t.add(m);
      }
    merge(t);
    return t;
  };
  const tray = (x: number, y: number, z: number, turn: number, full: boolean) => {
    if (!made.has(full)) made.set(full, box(full));
    const t = made.get(full)!.clone();
    t.position.set(x, y, z);
    t.rotation.y = turn;
    room.add(t);
  };

  // --- cards in clear stands on the shelf, between the counters
  const card = new T.MeshPhysicalMaterial({ roughness: 0.55, map: picture(96, 132, 4, (g) => {
    g.fillStyle = '#f4f1e8';
    g.fillRect(0, 0, 96, 132);
    g.fillStyle = look.seat;
    g.fillRect(0, 0, 96, 26);
    text(g, 'ご案内', 48, 13.5, 13, '#fff');
    text(g, '呼出ボタンで', 48, 44, 10.5, '#2a2622');
    text(g, '係員がうかがいます', 48, 59, 9.4, '#2a2622');
    g.fillStyle = look.lamp;
    g.beginPath();
    g.arc(48, 90, 17, 0, 7);
    g.fill();
    text(g, '呼出', 48, 90.5, 11, '#fff');
    g.fillStyle = '#8a857b';
    for (let i = 0; i < 2; i++) g.fillRect(16, 114 + i * 6, 64 - i * 14, 2);
  }) });
  card.color.setScalar(0.5); // it stands right under the lights
  const acrylic = new T.MeshPhysicalMaterial({ color: '#ffffff', transparent: true, opacity: 0.14, roughness: 0.05, clearcoat: 1 });
  const plane = new T.PlaneGeometry(1, 1);
  const sheet = (m: T.Material, w: number, h: number, x: number, y: number, z: number, lean = 0) => {
    const o = put(plane, m, x, y, z);
    o.scale.set(w, h, 1);
    o.rotation.x = lean;
    return o;
  };

  for (let k = -last; k <= last; k++) {
    const x0 = k * pitch + width / 2;
    const gap = pitch - width;
    // the same everywhere would look like a pattern
    const kind = (((k * 5 + 2) % 4) + 4) % 4;
    if (look.ashtrays) ash(x0 + gap - 44);
    else if (kind === 1) cup(x0 + at.x);
    else if (kind === 3) bottle(x0 + at.x);
    sheet(card, 92, 126, x0 + gap / 2, top + 72, -118, -0.14);
    const cover = put(new RoundedBoxGeometry(98, 132, 3, 1, 1), acrylic, x0 + gap / 2, top + 71, -114);
    cover.rotation.x = -0.14;
    put(new RoundedBoxGeometry(100, 5, 46, 2, 2), acrylic, x0 + gap / 2, top + 5, -116);
    if (look.medals && (k === -3 || k === 2 || k === 5)) {
      const n = 3 + (k & 1);
      for (let i = 0; i < n; i++) tray(k * pitch + 330, floorY + i * 76, 190 + (i % 2) * 5, 0.05 * ((i % 3) - 1), i === n - 1);
      touch(k * pitch + 330, floorY, 190, 400, 260);
    }
  }

  // --- over the island: banners on a rail
  const banner = new T.MeshPhysicalMaterial({ roughness: 0.85, side: T.DoubleSide, map: picture(300, 420, 2, (g) => {
    const p = g.createLinearGradient(0, 0, 0, 420);
    p.addColorStop(0, look.seat);
    p.addColorStop(1, look.plinth);
    g.fillStyle = p;
    g.fillRect(0, 0, 300, 420);
    g.strokeStyle = look.cove.color;
    g.lineWidth = 7;
    g.strokeRect(14, 14, 272, 392);
    // an own device: three rings behind a star
    g.lineWidth = 5;
    for (const r of [56, 80, 104]) (g.beginPath(), g.arc(150, 176, r, 0, 7), g.stroke());
    g.fillStyle = '#fff6e0';
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 ? 24 : 60;
      g.lineTo(150 + r * Math.sin((i * Math.PI) / 5), 176 - r * Math.cos((i * Math.PI) / 5));
    }
    g.fill();
    text(g, b.banner, 150, 336, b.banner.length > 5 ? 38 : 54, '#fff6e0');
  }) });
  put(new T.CylinderGeometry(7, 7, 2 * last * pitch, 12), steel, 0, ceilingY - 110, -360).rotation.z = Math.PI / 2;
  for (let k = -last; k <= last; k += 2) {
    const x = k * pitch;
    // hung cloth is never flat
    const cloth = new T.PlaneGeometry(300, 420, 10, 1);
    const p = cloth.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) / 38 + k) * 5);
    cloth.computeVertexNormals();
    put(cloth, banner, x, ceilingY - 325, -360);
    for (const s of [-1, 1]) put(new T.CylinderGeometry(1.5, 1.5, 110, 6), steel, x + s * 140, ceilingY - 55, -360);
  }

  // --- the ends of the island: lit columns
  for (const s of [-1, 1]) {
    const x = s * ((last + 0.5) * pitch + 70);
    put(new RoundedBoxGeometry(140, ceilingY - floorY - 500, 700, 3, 14), dark, x, (ceilingY + floorY - 500) / 2, -260);
    for (const z of [96, 62]) put(new RoundedBoxGeometry(24, 1500, 16, 2, 6), glow(z > 80 ? look.cove.color : look.lamp, 2.2), x, floorY + 1150, z);
  }

  // --- ceiling: air outlets, speakers, cameras, detectors, sprinklers
  const slots = new T.MeshPhysicalMaterial({ roughness: 0.6, map: picture(600, 600, 0.6, (g) => {
    g.fillStyle = '#cfcdc6';
    g.fillRect(0, 0, 600, 600);
    for (let r = 250; r > 60; r -= 38) {
      g.strokeStyle = '#25252a';
      g.lineWidth = 15;
      g.strokeRect(300 - r, 300 - r, 2 * r, 2 * r);
    }
  }) });
  for (let i = -3; i <= 3; i++) {
    const x = i * 2400 + 600;
    const vent = put(plane, slots, x, ceilingY - 6, 1700);
    vent.scale.set(600, 600, 1);
    vent.rotation.x = Math.PI / 2;
    put(new T.CylinderGeometry(105, 105, 10, 32), white, x + 900, ceilingY - 5, 1500);
    put(new T.CylinderGeometry(84, 84, 4, 32), dark, x + 900, ceilingY - 12, 1500);
    put(new T.CylinderGeometry(62, 66, 40, 28), white, x + 1500, ceilingY - 20, 350);
    put(new T.SphereGeometry(52, 28, 14, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new T.MeshPhysicalMaterial({ color: '#08080a', roughness: 0.06, clearcoat: 1 }), x + 1500, ceilingY - 38, 350);
    put(new T.CylinderGeometry(52, 58, 34, 28), white, x + 300, ceilingY - 17, 500);
    put(new T.CylinderGeometry(9, 9, 46, 12), steel, x + 1900, ceilingY - 23, 1200);
    put(new T.CylinderGeometry(24, 24, 4, 20), steel, x + 1900, ceilingY - 46, 1200);
  }

  // --- the way out, over the far end of the aisle
  const exit = new T.MeshBasicMaterial({ map: picture(420, 150, 2, (g) => {
    g.fillStyle = '#0f8f4c';
    g.fillRect(0, 0, 420, 150);
    text(g, '非常口', 270, 78, 66, '#ffffff');
    g.fillStyle = '#ffffff';
    g.fillRect(28, 22, 74, 106);
    g.strokeStyle = '#0f8f4c';
    g.lineCap = 'round';
    g.lineWidth = 11;
    for (const l of [[66, 58, 58, 84], [58, 84, 76, 98], [76, 98, 70, 118], [58, 84, 42, 108], [66, 60, 86, 74], [64, 60, 44, 70]]) (g.beginPath(), g.moveTo(l[0], l[1]), g.lineTo(l[2], l[3]), g.stroke());
    g.beginPath();
    g.arc(72, 42, 8, 0, 7);
    g.fillStyle = '#0f8f4c';
    g.fill();
  }) });
  exit.color.setScalar(1.3);
  for (const s of [-1, 1]) {
    const x = s * 7300;
    put(new RoundedBoxGeometry(50, 170, 440, 2, 6), white, x, ceilingY - 230, 900);
    const face = put(plane, exit, x - s * 27, ceilingY - 230, 900);
    face.scale.set(420, 150, 1);
    face.rotation.y = -s * Math.PI / 2;
  }
}
