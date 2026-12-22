import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import type { HallLook } from './hall.ts';

/**
 * The unit beside each machine that takes notes and lends medals. Two kinds, by what makers publish and
 * share (docs/research/hall.md): 100 × 810 mm with a jointed spout for machines with medals, and 44 × 809 mm
 * without one for medalless machines. Modules, places and proportions are common; faces and words are our own.
 * Its own millimetres: x from the side at the machine it serves, y down from its top, z out of its front.
 */
export const LENDER = {
  medal: { w: 100, screen: { w: 54, h: 95 } },
  card: { w: 44, screen: { w: 58, h: 103 } },
} as const;
const HEIGHT = 797;

export interface LenderView {
  /** yen put in and not yet lent */
  balance: number;
  /** medals lent so far */
  lent: number;
  /** medals for 1,000 yen */
  rate: number;
  /** medals are running out of the spout */
  busy: boolean;
}

const PX = 5;
type Pen = CanvasRenderingContext2D;
const word = (g: Pen, t: string, x: number, y: number, size: number, fill: string, align: CanvasTextAlign = 'center', turn = 0) => {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.font = `700 ${size}px sans-serif`;
  g.textAlign = align;
  g.textBaseline = 'middle';
  g.fillStyle = fill;
  g.fillText(t, 0, 0);
  g.restore();
};
const slab = (g: Pen, x: number, y: number, w: number, h: number, r: number, top: string, bottom = top, edge?: string) => {
  const p = g.createLinearGradient(0, y, 0, y + h);
  p.addColorStop(0, top);
  p.addColorStop(1, bottom);
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = p;
  g.fill();
  if (edge) ((g.strokeStyle = edge), (g.lineWidth = 0.5), g.stroke());
};

/** the touch panel, drawn on 54 × 95 units */
function drawScreen(g: Pen, look: HallLook, v: LenderView) {
  slab(g, 0, 0, 54, 95, 0, '#10203c', '#060b18');
  slab(g, 0, 0, 54, 9, 0, '#e8edf6', '#c3cede');
  word(g, 'メダル貸出', 3, 4.7, 4.6, '#13213c', 'left');
  word(g, v.busy ? '貸出中' : '受付中', 51, 4.7, 3.8, v.busy ? '#c02a1a' : '#12733e', 'right');
  slab(g, 2.5, 11.5, 49, 31, 1.6, '#0a1224', '#0d1a34', '#3d568a');
  word(g, '残高', 5, 16.5, 4, '#9fb2d6', 'left');
  word(g, v.balance.toLocaleString(), 43, 25, 11.5, '#ffd35a', 'right');
  word(g, '円', 49.5, 27, 4.2, '#ffd35a', 'right');
  g.fillStyle = '#2b3e68';
  g.fillRect(5, 32.4, 44, 0.4);
  word(g, '貸出 計', 5, 37.4, 4, '#9fb2d6', 'left');
  word(g, `${v.lent.toLocaleString()} 枚`, 49.5, 37.4, 5.2, '#e8eefb', 'right');
  slab(g, 2.5, 45.5, 49, 20, 2.4, v.busy ? '#5b4a1c' : '#ffcf4a', v.busy ? '#3d3212' : '#d98a0c', v.busy ? '#7a6426' : '#fff0b8');
  word(g, '貸 出', 27, 53, 9, v.busy ? '#a89868' : '#2a1800');
  word(g, `1,000円 ${v.rate}枚`, 27, 61.4, 3.9, v.busy ? '#a89868' : '#3a2400');
  slab(g, 2.5, 68, 23.5, 12, 1.8, '#b7445a', '#7c1f34', '#e08c9c');
  word(g, '返却', 14.2, 74.2, 5.4, '#ffe9ee');
  slab(g, 28, 68, 23.5, 12, 1.8, '#3f8f7c', '#1f5b4d', '#8fd2c1');
  word(g, '呼出', 39.8, 74.2, 5.4, '#e9fff9');
  slab(g, 0, 83, 54, 12, 0, '#050810');
  word(g, v.busy ? (look.medals ? 'メダルをお取りください' : '持ちメダルに加えています') : '紙幣を入れるか 貸出 を', 27, 87, 3.7, look.lamp);
  word(g, v.busy ? '少々お待ちください' : '押してください', 27, 91.8, 3.7, look.lamp);
}

/** a flat strip bent along a path: `profile` runs across it, in the path's own right and up */
function sweep(path: T.Curve<T.Vector3>, profile: [number, number][], steps: number, scale: (t: number) => number) {
  const position: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  const up = new T.Vector3(0, 1, 0);
  const [side, lift] = [new T.Vector3(), new T.Vector3()];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const p = path.getPointAt(t);
    const along = path.getTangentAt(t);
    side.crossVectors(along, up).normalize();
    lift.crossVectors(side, along).normalize();
    const k = scale(t);
    profile.forEach(([x, y], j) => {
      position.push(p.x + (side.x * x + lift.x * y) * k, p.y + (side.y * x + lift.y * y) * k, p.z + (side.z * x + lift.z * y) * k);
      uv.push(j / (profile.length - 1), t);
      if (i < steps && j < profile.length - 1) {
        const a = i * profile.length + j;
        index.push(a, a + 1, a + profile.length, a + 1, a + profile.length + 1, a + profile.length);
      }
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** where the touch panel sits: the middle of its left edge, its height and how far it turns to the player */
const panel = (medal: boolean) => (medal ? { x: 4, z: 20, y: 141, turn: 0.46, body: 60 } : { x: 3, z: 8, y: 222, turn: 0.86, body: 38 });

/** the panel's plane, for the picture that never changes and for the live one of the player's own unit */
function place(o: T.Object3D, medal: boolean, forward: number) {
  const { screen } = medal ? LENDER.medal : LENDER.card;
  const { x, y, z, turn } = panel(medal);
  const across = new T.Vector3(Math.cos(turn), 0, Math.sin(turn));
  const out = new T.Vector3(-Math.sin(turn), 0, Math.cos(turn));
  o.position.set(x, -(y + screen.h / 2), z).addScaledVector(across, screen.w / 2 + 3).addScaledVector(out, forward);
  o.rotation.y = -turn;
}

/** One unit. The group's origin is its upper corner next to the machine; parts share few materials, for merging. */
export function lender(look: HallLook): T.Group {
  const medal = look.medals;
  const { w, screen } = medal ? LENDER.medal : LENDER.card;
  const unit = new T.Group();
  const gloss = new T.MeshPhysicalMaterial({ color: '#0c0d10', roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.06 });
  const satin = new T.MeshStandardMaterial({ color: '#17181c', roughness: 0.5 });
  const pit = new T.MeshStandardMaterial({ color: '#020203', roughness: 1 });
  const steel = new T.MeshStandardMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.22 });
  const smoke = new T.MeshPhysicalMaterial({ color: '#15171c', roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, side: T.DoubleSide });
  const lampOn = new T.MeshBasicMaterial({ color: new T.Color(look.lamp).lerp(new T.Color('#ffffff'), 0.25).multiplyScalar(1.9) });
  const blue = new T.MeshBasicMaterial({ color: new T.Color('#49a6ff').multiplyScalar(1.7) });
  const green = new T.MeshBasicMaterial({ color: new T.Color('#3be08a').multiplyScalar(1.8) });
  const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const o = new T.Mesh(g, m);
    o.position.set(x, -y, z);
    unit.add(o);
    return o;
  };
  /** from its left, top and back edge */
  const block = (m: T.Material, x: number, y: number, z: number, bw: number, h: number, d: number, r = 2) =>
    add(new RoundedBoxGeometry(bw, h, d, 3, Math.min(r, bw / 2.01, h / 2.01, d / 2.01)), m, x + bw / 2, y + h / 2, z + d / 2);
  const disc = (m: T.Material, x: number, y: number, z: number, r0: number, r1: number, d: number) => {
    const o = add(new T.CylinderGeometry(r1, r0, d, 36), m, x, y, z + d / 2);
    o.rotation.x = Math.PI / 2;
    return o;
  };
  const screw = (x: number, y: number) => (disc(steel, x, y, 2.6, 2.4, 1.9, 1.2), block(pit, x - 1.7, y - 0.3, 3.5, 3.4, 0.6, 0.5, 0.2), block(pit, x - 0.3, y - 1.7, 3.5, 0.6, 3.4, 0.5, 0.2));

  // body, and one faceplate for each module with a shadow gap between them
  block(satin, 0, 0, -282, w, HEIGHT, 282, 1.5);
  const cuts = medal ? [0, 113, 336, 446, 672, HEIGHT] : [0, 40, 196, 446, 604, 738, HEIGHT];
  for (let i = 1; i < cuts.length; i++) {
    block(i === cuts.length - 1 ? satin : gloss, 0.6, cuts[i - 1] + 0.7, -3, w - 1.2, cuts[i] - cuts[i - 1] - 1.4, 6, 2.4);
    block(pit, 1, cuts[i] - 1.4, -1, w - 2, 2.8, 1.2, 0.3);
  }

  // --- print on the plates
  const c = Object.assign(document.createElement('canvas'), { width: w * PX, height: HEIGHT * PX });
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  const ink = '#c9ced8';
  /** a card or a note going in, as a pictogram */
  const going = (x: number, y: number, k: number) => {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 0.7;
    g.strokeRect(-5, -8, 10, 6);
    g.beginPath();
    g.arc(0, -5, 1.6, 0, 7);
    g.stroke();
    g.restore();
    g.fillStyle = ink;
    g.beginPath();
    g.moveTo(x - 3 * k, y);
    g.lineTo(x + 3 * k, y);
    g.lineTo(x, y + 3.6 * k);
    g.fill();
  };
  if (medal) {
    word(g, '紙幣', 50, 62, 6, ink);
    word(g, '1000 2000 5000 10000', 50, 70.5, 4.4, '#9aa0ad');
    going(50, 86, 1.1);
    word(g, 'カ ー ド', 91, 226, 5, ink, 'center', Math.PI / 2);
    going(80, 268, 0.9);
    g.strokeStyle = '#59a8ff';
    g.lineWidth = 0.9;
    for (const r of [3, 5.6, 8.2]) (g.beginPath(), g.arc(80, 300, r, -2.3, -0.84), g.stroke());
    word(g, 'タッチ', 80, 306, 3.8, ink);
    word(g, 'メダル払出口', 50, 454.5, 4.6, ink);
    slab(g, 12, 700, 76, 66, 1.6, '#ece9df');
    slab(g, 12, 700, 76, 12, 1.6, look.seat);
    word(g, 'ご利用方法', 50, 706.4, 6, '#ffffff');
    ['① 紙幣を入れてください', '② 貸出を押してください', '③ メダルは下の皿へ出ます', '　 係員は呼出でどうぞ'].forEach((t, i) => word(g, t, 15, 720 + i * 8, 5, '#2c2a26', 'left'));
    word(g, '18歳未満の方の遊技はお断りします', 50, 757, 4, '#a3242c');
  } else {
    word(g, '紙幣投入口', 22, 52, 5.2, ink);
    going(22, 64, 0.8);
    word(g, '1000 2000', 22, 184, 4, '#9aa0ad');
    word(g, '5000 10000', 22, 189.5, 4, '#9aa0ad');
    word(g, '呼出', 22, 477, 5, ink);
    word(g, 'カード挿入口', 22, 613, 5, ink);
    going(22, 625, 0.8);
    word(g, '18歳未満お断り', 22, 730, 4.4, '#9aa0ad');
  }
  const print = new T.CanvasTexture(c);
  print.colorSpace = T.SRGBColorSpace;
  print.anisotropy = 8;
  add(new T.PlaneGeometry(w, HEIGHT), new T.MeshStandardMaterial({ map: print, transparent: true, roughness: 0.6, depthWrite: false, emissive: '#ffffff', emissiveMap: print, emissiveIntensity: 0.12 }), w / 2, HEIGHT / 2, 3.25);

  // --- touch panel: a wedge that turns its face to the player, with the status lamp as its shoulder
  const { x: sx, y: sy, z: sz, turn, body } = panel(medal);
  const long = screen.w + 6;
  const [tipX, tipZ] = [sx + long * Math.cos(turn), sz + long * Math.sin(turn)];
  const outline = (grow: number) => {
    const o = new T.Shape();
    // seen from above: x across, y out of the front
    o.moveTo(sx - grow, -2);
    o.lineTo(sx - grow, sz + grow);
    o.lineTo(tipX, tipZ + grow);
    o.quadraticCurveTo(tipX + 5 + grow, tipZ + 1 + grow, tipX + 5 + grow, tipZ - 5);
    o.lineTo(Math.max(tipX + 5 + grow, sx + body), -2);
    o.closePath();
    return o;
  };
  const wedge = (m: T.Material, from: number, to: number, grow = 0) => {
    const e = new T.ExtrudeGeometry(outline(grow), { depth: to - from - 2, bevelSize: 1, bevelThickness: 1, bevelSegments: 3, curveSegments: 10 });
    e.rotateX(Math.PI / 2); // drawn from above, pulled down
    return add(e, m, 0, from + 1, 0);
  };
  const [top, low] = [sy - 26, sy + screen.h + (medal ? 62 : 34)];
  wedge(lampOn, top, sy - 7);
  wedge(gloss, sy - 6.4, low);
  // the way the wedge grows out of the plate above and below
  block(satin, sx, top - 8, 0, body - 4, 9, 10, 3);
  block(satin, sx, low - 1, 0, body - 4, 9, 10, 3);
  const still = Object.assign(document.createElement('canvas'), { width: 324, height: 570 });
  const sg = still.getContext('2d')!;
  sg.scale(6, 6);
  drawScreen(sg, look, { balance: 0, lent: 0, rate: 50, busy: false });
  const pic = new T.CanvasTexture(still);
  pic.colorSpace = T.SRGBColorSpace;
  const glass = add(new T.PlaneGeometry(screen.w, screen.h), new T.MeshBasicMaterial({ map: pic, color: new T.Color().setScalar(0.85) }), 0, 0, 0);
  place(glass, medal, 1.4);
  const frame = (dx: number, dy: number, fw: number, fh: number) => {
    const o = add(new RoundedBoxGeometry(fw, fh, 1.6, 2, 0.7), pit, 0, 0, 0);
    place(o, medal, 1.3);
    o.position.x += dx * Math.cos(turn);
    o.position.z += dx * Math.sin(turn);
    o.position.y += dy;
  };
  for (const s of [-1, 1]) (frame((s * (screen.w + 1.6)) / 2, 0, 1.8, screen.h + 3.4), frame(0, (s * (screen.h + 1.6)) / 2, screen.w + 3.4, 1.8));
  /** something on the wedge's face, by its distance from the panel's middle */
  const onFace = (geometry: T.BufferGeometry, m: T.Material, dx: number, dy: number, out: number, round = false) => {
    const o = add(geometry, m, 0, 0, 0);
    place(o, medal, out);
    o.position.x += dx * Math.cos(turn);
    o.position.z += dx * Math.sin(turn);
    o.position.y -= dy;
    if (round) o.rotation.set(Math.PI / 2, 0, turn, 'XYZ');
    return o;
  };
  if (medal) {
    // keys under the panel for when it fails, and the speaker of its voice
    for (const [i, m] of [satin, satin, satin].entries()) onFace(new RoundedBoxGeometry(13, 7, 4, 3, 1.6), m, -18 + i * 18, screen.h / 2 + 13, 1.4);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) onFace(new T.CircleGeometry(0.95, 10), pit, -16 + i * 4, screen.h / 2 + 28 + j * 4, 1.12);
  }
  // light along the panel's outer edge, seen from the aisle
  const strip = add(new RoundedBoxGeometry(2.6, screen.h * 0.86, 2.6, 3, 1.2), lampOn, tipX + 5.6, sy + screen.h / 2, tipZ - 4);
  strip.rotation.y = 0.3;

  /** a mouth: two lips that lead in, the dark slit between, a line of light along it */
  const mouth = (x: number, y: number, len: number, upright: boolean, light: T.Material) => {
    const bar = (m: T.Material, off: number, thick: number, deep: number, inset = 0, r = 2) =>
      upright ? block(m, x + off, y + inset, 1, thick, len - 2 * inset, deep, r) : block(m, x + inset, y + off, 1, len - 2 * inset, thick, deep, r);
    bar(satin, -1.5, 19, 4.4, -2.5, 2.2);
    bar(gloss, 0, 5.4, 11);
    bar(gloss, 10.6, 5.4, 14.5);
    bar(pit, 5, 6, 4.9, 1.5, 0.4);
    bar(light, 9.6, 1.1, 10, 3, 0.4);
    for (const e of [0, len - 5]) upright ? block(gloss, x + 1, y + e, 1, 14, 5, 9.5, 1.6) : block(gloss, x + e, y + 1, 1, 5, 14, 9.5, 1.6);
  };
  if (medal) {
    mouth(9, 27, 82, false, green);
    for (let i = 0; i < 3; i++) disc(green, 42 + i * 8, 52, 2.6, 1.4, 1.2, 0.9);
    mouth(72.4, 196, 62, true, blue);
  } else {
    mouth(14.4, 72, 104, true, green);
    mouth(14.4, 634, 86, true, blue);
    // lamp on top, all round the head
    block(lampOn, 1.2, 2, -20, w - 2.4, 35, 25, 4);
    disc(steel, 22, 462, 3, 7.6, 7, 2.4);
    disc(gloss, 22, 462, 4, 5.8, 4.9, 4.4);
    for (let i = 0; i < 7; i++) for (let j = 0; j < 22; j++) add(new T.CircleGeometry(0.9, 8), pit, 10 + i * 4, 492 + j * 4.6, 3.15);
  }
  const [keyX, keyY] = medal ? [50, 384] : [22, 768];
  disc(steel, keyX, keyY, 3, medal ? 10.4 : 8, medal ? 9.6 : 7.4, 3.4); // lock of the service door
  disc(steel, keyX, keyY, 5, medal ? 7 : 5.4, medal ? 6.6 : 5, 2.6);
  block(pit, keyX - 0.8, keyY - 4, 6.6, 1.6, 8, 1.3, 0.3);
  for (const y of cuts.slice(1, -1)) for (const x of medal ? [6, w - 6] : [5, w - 5]) if (medal || y > 500) screw(x, y - 7);

  if (medal) {
    // --- hopper mouth: a collar, a smoked guard round it, and the spout that swings to the tray
    block(satin, 10, 466, 0, 80, 26, 46, 7);
    block(gloss, 15, 488, 0, 70, 92, 62, 14);
    block(pit, 24, 560, 20, 52, 26, 36, 6);
    const guard = new T.CylinderGeometry(47, 40, 88, 40, 1, true, -Math.PI / 2, Math.PI);
    guard.scale(1, 1, 1.5);
    add(guard, smoke, 50, 516, 4);
    const rim = new T.TorusGeometry(47, 1.6, 8, 40, Math.PI);
    rim.rotateX(Math.PI / 2);
    rim.scale(1, 1, 1.5);
    add(rim, gloss, 50, 472, 4);
    // from the unit across the gap to over the right end of the tray (z grows toward the player)
    const path = new T.CatmullRomCurve3([[50, 566, 40], [49, 600, 64], [40, 642, 88], [16, 682, 102], [-16, 710, 102], [-44, 730, 92]].map(([x, y, z]) => new T.Vector3(x, -y, z)));
    const trough: [number, number][] = [];
    for (const r of [20, 17.6]) {
      const arc = Array.from({ length: 13 }, (_, i): [number, number] => [r * Math.cos(Math.PI + (i / 12) * Math.PI), r * 0.9 * Math.sin(Math.PI + (i / 12) * Math.PI)]);
      const wall: [number, number][] = [[-r, 9], ...arc, [r, 9]];
      trough.push(...(r === 20 ? wall : wall.reverse()));
    }
    trough.push(trough[0]);
    const black = gloss.clone();
    black.side = T.DoubleSide;
    // links: each a little narrower at its end than the next one's mouth, like a cable guide
    add(sweep(path, trough, 96, (t) => 1.06 - 0.14 * t + 0.09 * (1 - ((t * 7) % 1))), black, 0, 0, 0);
    // soft fingers at the end that let the medals down
    const end = path.getPointAt(1);
    const on = path.getTangentAt(1);
    const across = new T.Vector3().crossVectors(on, new T.Vector3(0, 1, 0)).normalize();
    for (let i = -3; i <= 3; i++) {
      const o = add(new RoundedBoxGeometry(4.2, 25, 1.8, 2, 0.8), satin, 0, 0, 0);
      o.position.copy(end).addScaledVector(across, i * 5).addScaledVector(on, 7).add(new T.Vector3(0, -7 - 2.4 * (3 - Math.abs(i)), 0));
      o.quaternion.setFromUnitVectors(new T.Vector3(0, -1, 0), on.clone().add(new T.Vector3(0, -1.3, 0)).normalize());
    }
    for (const t of [0.02, 0.3]) {
      const p = path.getPointAt(t);
      for (const s of [-1, 1]) add(new T.SphereGeometry(3.4, 14, 10), steel, 0, 0, 0).position.copy(p).add(new T.Vector3(s * 21, 2, 0));
    }
  }
  return unit;
}

/** The player's own unit: its panel is live and it can be pressed. Everything else of it is part of the hall. */
export interface LiveLender {
  group: T.Group;
  /** what the player presses: 貸出 on the panel or the note slot, and 呼出 on the panel */
  lend: T.Object3D[];
  call: T.Object3D;
  show(v: LenderView): void;
}

export function liveLender(look: HallLook): LiveLender {
  const medal = look.medals;
  const { screen } = medal ? LENDER.medal : LENDER.card;
  const group = new T.Group();
  group.name = 'LENDER';
  const [w, h] = [324, 570];
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.scale(6, 6);
  // pixels, not the canvas itself: uploading canvases during play stalls iOS (docs/research/rendering.md)
  const tex = new T.DataTexture(new Uint8ClampedArray(w * h * 4), w, h);
  tex.colorSpace = T.SRGBColorSpace;
  tex.flipY = true;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  const face = new T.Mesh(new T.PlaneGeometry(screen.w, screen.h), new T.MeshBasicMaterial({ map: tex, color: new T.Color().setScalar(0.85), polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
  face.name = 'LENDER.screen';
  place(face, medal, 2.6);
  const slot = new T.Mesh(medal ? new T.BoxGeometry(96, 60, 24) : new T.BoxGeometry(42, 130, 24), new T.MeshBasicMaterial({ visible: false }));
  slot.name = 'LENDER.slot';
  slot.position.set(medal ? 50 : 22, medal ? -40 : -124, 10);
  /** a field of the panel, by its place in drawScreen */
  const field = (name: string, x: number, y: number, fw: number, fh: number) => {
    const o = new T.Mesh(new T.PlaneGeometry((fw / 54) * screen.w, (fh / 95) * screen.h), slot.material);
    o.name = name;
    place(o, medal, 3.4);
    o.translateX(((x + fw / 2) / 54 - 0.5) * screen.w).translateY((0.5 - (y + fh / 2) / 95) * screen.h);
    group.add(o);
    return o;
  };
  const lend = field('LENDER.lend', 1, 43, 52, 24);
  const call = field('LENDER.call', 27, 67, 26, 14.5);
  group.add(face, slot);
  let last = '';
  return {
    group,
    lend: [lend, slot],
    call,
    show(v) {
      const key = JSON.stringify(v);
      if (key === last) return;
      last = key;
      drawScreen(g, look, v);
      tex.image.data = g.getImageData(0, 0, w, h).data;
      tex.needsUpdate = true;
    },
  };
}
