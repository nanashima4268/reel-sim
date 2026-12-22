import * as T from 'three';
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
  const pad = new T.MeshStandardMaterial({ color: look.seat, roughness: 0.7 });
  const shell = new T.MeshPhysicalMaterial({ color: '#101013', roughness: 0.34, clearcoat: 0.4, clearcoatRoughness: 0.2, side: T.DoubleSide });
  const steel = new T.MeshStandardMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.2 });
  const seat = 520;
  // seat: a deep cushion with a welt round it, on a pan
  add(new RoundedBoxGeometry(410, 74, 390, 6, 34), leather, 0, seat, 610);
  add(new RoundedBoxGeometry(414, 9, 394, 3, 4), pad, 0, seat - 8, 610);
  add(new RoundedBoxGeometry(350, 26, 330, 3, 10), shell, 0, seat - 46, 610);
  // back: padded inside, a shell with a coloured inset and a pocket outside
  add(bent(400, 380, 26, 80, 62, 0.16), shell, 0, seat + 250, 812);
  add(bent(350, 320, 30, 70, 52, 0.16), leather, 0, seat + 252, 790);
  add(bent(300, 236, 6, 50, 40, 0.16), pad, 0, seat + 276, 848);
  add(bent(250, 104, 34, 18, 26, 0.12), new T.MeshStandardMaterial({ color: '#b9b7a4', roughness: 0.6 }), 0, seat + 118, 822);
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
  add(new T.CylinderGeometry(150, 165, 12, 40), steel, 0, 6, 610);
  return s;
}

/** everything that never moves and never gets in the way of the camera */
export function props(room: T.Scene, look: HallLook, b: Bay) {
  const { pitch, width, last, top, bottom, floorY, ceilingY } = b;
  const put = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(g, m);
    mesh.position.set(x, y, z);
    room.add(mesh);
    return mesh;
  };
  const steel = new T.MeshStandardMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.24 });
  const white = new T.MeshStandardMaterial({ color: '#aeada7', roughness: 0.6 });
  const dark = new T.MeshStandardMaterial({ color: '#121216', roughness: 0.45 });
  const glow = (color: string, k: number) => new T.MeshBasicMaterial({ color: new T.Color(color).multiplyScalar(k) });

  // --- on the ledge, in the gaps between machines
  const ash = (x: number) => {
    put(new T.CylinderGeometry(39, 34, 26, 36, 1, true), steel, x, bottom + 13, 16).material = Object.assign(steel.clone(), { side: T.DoubleSide });
    put(new T.CylinderGeometry(34, 34, 3, 36), dark, x, bottom + 6, 16);
    put(new T.TorusGeometry(39, 2.4, 8, 40), steel, x, bottom + 26, 16).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + 0.4;
      put(new T.BoxGeometry(13, 5, 9), steel, x + Math.cos(a) * 37, bottom + 26, 16 + Math.sin(a) * 37).rotation.y = -a;
    }
  };
  const paper = new T.MeshStandardMaterial({ map: picture(180, 90, 2, (g) => {
    g.fillStyle = '#efece4';
    g.fillRect(0, 0, 180, 90);
    g.fillStyle = look.seat;
    g.fillRect(0, 30, 180, 22);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 12; i++) g.fillRect(i * 15 + 3, 39, 8, 4);
  }), roughness: 0.8 });
  paper.color.setScalar(0.62);
  const cup = (x: number) => {
    put(new T.CylinderGeometry(36, 26, 88, 32), paper, x, bottom + 45, 14);
    put(new T.CylinderGeometry(38, 38, 5, 32), white, x, bottom + 91, 14);
  };
  const bottle = (x: number) => {
    const clear = new T.MeshPhysicalMaterial({ color: '#a8d2e0', roughness: 0.06, transparent: true, opacity: 0.42, clearcoat: 1 });
    const profile = [[0, 0], [30, 0], [32, 8], [32, 60], [29, 68], [32, 76], [32, 134], [24, 160], [13, 178], [13, 190], [0, 190]].map(([r, y]) => new T.Vector2(r, y));
    put(new T.LatheGeometry(profile, 32), clear, x, bottom, 14);
    put(new T.CylinderGeometry(32.6, 32.6, 50, 32, 1, true), paper, x, bottom + 105, 14);
    put(new T.CylinderGeometry(15, 15, 17, 24), white, x, bottom + 196, 14);
  };

  // --- medal boxes: open trays with a rim and grips, stacked by the plinth
  const plastic = new T.MeshPhysicalMaterial({ color: look.box, roughness: 0.32, clearcoat: 0.5, side: T.DoubleSide });
  const tray = (x: number, y: number, z: number, turn: number) => {
    const t = new T.Group();
    const part = (w: number, h: number, d: number, px: number, py: number, pz: number, r = 3) => {
      const m = new T.Mesh(new RoundedBoxGeometry(w, h, d, 2, r), plastic);
      m.position.set(px, py, pz);
      t.add(m);
    };
    part(300, 6, 170, 0, 3, 0);
    for (const s of [-1, 1]) {
      part(300, 82, 5, 0, 42, s * 84, 2);
      part(5, 82, 170, s * 149, 42, 0, 2);
      part(318, 9, 13, 0, 84, s * 87);
      part(13, 9, 186, s * 153, 84, 0);
      for (let i = -3; i <= 3; i++) part(6, 66, 4, i * 40, 44, s * 88, 1); // ribs
    }
    t.position.set(x, y, z);
    t.rotation.y = turn;
    room.add(t);
  };

  // --- cards in clear stands on the shelf, between the counters
  const card = new T.MeshStandardMaterial({ roughness: 0.55, map: picture(96, 132, 4, (g) => {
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
    const spot = x0 + gap / 2 + 24;
    // the same everywhere would look like a pattern
    const kind = (((k * 5 + 2) % 4) + 4) % 4;
    if (look.ashtrays) ash(x0 + gap - 44);
    else if (kind === 1) cup(spot + 14);
    else if (kind === 3) bottle(spot + 14);
    sheet(card, 92, 126, x0 + gap / 2, top + 72, -118, -0.14);
    const cover = put(new RoundedBoxGeometry(98, 132, 3, 1, 1), acrylic, x0 + gap / 2, top + 71, -114);
    cover.rotation.x = -0.14;
    put(new RoundedBoxGeometry(100, 5, 46, 2, 2), acrylic, x0 + gap / 2, top + 5, -116);
    if (look.medals && (k === -3 || k === 2 || k === 5)) for (let i = 0; i < 3 + (k & 1); i++) tray(k * pitch + 330, floorY + i * 74, 190 + (i % 2) * 5, 0.05 * ((i % 3) - 1));
  }

  // --- over the island: banners on a rail
  const banner = new T.MeshStandardMaterial({ roughness: 0.85, side: T.DoubleSide, map: picture(300, 420, 2, (g) => {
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
    text(g, 'SLOT', 150, 336, 54, '#fff6e0');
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
  const slots = new T.MeshStandardMaterial({ roughness: 0.6, map: picture(600, 600, 0.6, (g) => {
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
