import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HallLook } from './hall.ts';
import { chuteParts } from './lender-chute.ts';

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
  /** what it is at: waiting, reading a note, letting medals go (`out` of `rate`), giving the card back */
  state: 'ready' | 'note' | 'lend' | 'card';
  out: number;
  /** the key of the panel that is being touched */
  touched: 'lend' | 'back' | 'call' | null;
}
/** what moves on it: ms since the note was offered and since the card came out (outside their time: at rest) */
export interface LenderMotion {
  note: number;
  card: number;
  lending: boolean;
}
/** ms from the note at the slot to its value on the panel, and how long the card takes to be given back (仮値) */
export const NOTE_MS = 1500;
export const CARD_MS = 2200;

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
  const { state, touched } = v;
  slab(g, 0, 0, 54, 95, 0, '#10203c', '#060b18');
  slab(g, 0, 0, 54, 9, 0, '#e8edf6', '#c3cede');
  word(g, 'メダル貸出', 3, 4.7, 4.6, '#13213c', 'left');
  const [status, tone] = { ready: ['受付中', '#12733e'], note: ['確認中', '#8a5a00'], lend: ['貸出中', '#c02a1a'], card: ['返却中', '#1f5fb0'] }[state];
  word(g, status, 51, 4.7, 3.8, tone, 'right');
  slab(g, 2.5, 11.5, 49, 31, 1.6, '#0a1224', '#0d1a34', '#3d568a');
  word(g, '残高', 5, 16.5, 4, '#9fb2d6', 'left');
  word(g, v.balance.toLocaleString(), 43, 25, 11.5, '#ffd35a', 'right');
  word(g, '円', 49.5, 27, 4.2, '#ffd35a', 'right');
  g.fillStyle = '#2b3e68';
  g.fillRect(5, 32.4, 44, 0.4);
  if (state === 'lend') {
    // counts with the medals as they leave
    g.fillStyle = '#ffcf4a';
    g.fillRect(5, 32.1, (44 * v.out) / v.rate, 1);
    word(g, look.medals ? '払出' : '加算', 5, 37.6, 4, '#9fb2d6', 'left');
    word(g, `${v.out} / ${v.rate} 枚`, 49.5, 37.6, 5.2, '#ffe9a8', 'right');
  } else {
    word(g, '貸出 計', 5, 37.4, 4, '#9fb2d6', 'left');
    word(g, `${v.lent.toLocaleString()} 枚`, 49.5, 37.4, 5.2, '#e8eefb', 'right');
  }
  /** a key: dark while it cannot be used, sunk and lit while it is touched */
  const key = (x: number, y: number, w: number, h: number, on: boolean, down: boolean, colors: [string, string, string], off: [string, string, string], draw: (ink: number) => void) => {
    slab(g, x, y + 0.9, w, h, 2.2, '#00000088');
    const [top, bottom, edge] = on ? colors : off;
    g.save();
    if (down) g.translate(0, 0.8);
    slab(g, x, y, w, h, 2.2, down ? bottom : top, down ? top : bottom, edge);
    draw(on ? 1 : 0);
    if (down) slab(g, x, y, w, h, 2.2, '#ffffff40');
    g.restore();
  };
  key(2.5, 45.5, 49, 20, state === 'ready', touched === 'lend', ['#ffcf4a', '#d98a0c', '#fff0b8'], ['#5b4a1c', '#3d3212', '#7a6426'], (on) => {
    word(g, '貸 出', 27, 53, 9, on ? '#2a1800' : '#a89868');
    word(g, `1,000円 ${v.rate}枚`, 27, 61.4, 3.9, on ? '#3a2400' : '#a89868');
  });
  key(2.5, 68, 23.5, 12, state === 'ready' && v.balance > 0, touched === 'back', ['#b7445a', '#7c1f34', '#e08c9c'], ['#4a2730', '#33151d', '#6d3d49'], (on) => word(g, '返却', 14.2, 74.2, 5.4, on ? '#ffe9ee' : '#a07c84'));
  key(28, 68, 23.5, 12, true, touched === 'call', ['#3f8f7c', '#1f5b4d', '#8fd2c1'], ['', '', ''], () => word(g, '呼出', 39.8, 74.2, 5.4, '#e9fff9'));
  slab(g, 0, 83, 54, 12, 0, '#050810');
  const [first, second] =
    state === 'note' ? ['紙幣を確認しています', '少々お待ちください']
    : state === 'lend' ? [look.medals ? 'メダルをお取りください' : '持ちメダルに加えています', '少々お待ちください']
    : state === 'card' ? ['カードを', 'お取りください']
    : v.balance > 0 ? ['貸出 を押してください', '終わるときは 返却']
    : ['紙幣を入れるか 貸出 を', '押してください'];
  word(g, first, 27, 87, 3.7, look.lamp);
  word(g, second, 27, 91.8, 3.7, look.lamp);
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

/** a lamp behind a milky cover: brightest where it faces the player, so that its form can be seen */
function frosted(g: T.BufferGeometry) {
  const n = g.attributes.normal;
  const color = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) color.fill(0.42 + 0.58 * Math.max(0, n.getZ(i)) ** 1.5 + 0.1 * Math.max(0, -n.getX(i)), 3 * i, 3 * i + 3);
  return g.setAttribute('color', new T.BufferAttribute(color, 3));
}
const tipOf = (medal: boolean): [number, number] => {
  const { x, z, turn } = panel(medal);
  const long = (medal ? LENDER.medal : LENDER.card).screen.w + 6;
  return [x + long * Math.cos(turn), z + long * Math.sin(turn)];
};
/** a slice of the wedge that carries the panel, between two heights */
function wedgeShape(medal: boolean, from: number, to: number, grow = 0) {
  const { x, z, body } = panel(medal);
  const [tipX, tipZ] = tipOf(medal);
  const o = new T.Shape();
  // seen from above: x across, y out of the front
  o.moveTo(x - grow, -2);
  o.lineTo(x - grow, z + grow);
  o.lineTo(tipX, tipZ + grow);
  o.quadraticCurveTo(tipX + 5 + grow, tipZ + 1 + grow, tipX + 5 + grow, tipZ - 5);
  o.lineTo(Math.max(tipX + 5 + grow, x + body), -2);
  o.closePath();
  const e = new T.ExtrudeGeometry(o, { depth: to - from - 2, bevelSize: 1, bevelThickness: 1, bevelSegments: 3, curveSegments: 10 });
  e.rotateX(Math.PI / 2); // drawn from above, pulled down
  return e.translate(0, -(from + 1), 0);
}
/** the slots: left or top end, and length, as `mouth` below takes them */
const SLOTS = {
  medal: { note: { x: 9, y: 27, len: 82, upright: false }, card: { x: 69.6, y: 196, len: 62, upright: true } },
  card: { note: { x: 14.4, y: 72, len: 104, upright: true }, card: { x: 14.4, y: 634, len: 86, upright: true } },
} as const;
type Slot = { x: number; y: number; len: number; upright: boolean };
const chuteMaterial = () => new T.MeshPhysicalMaterial({ color: '#101115', roughness: 0.24, clearcoat: 0.5, clearcoatRoughness: 0.12 });
/** the chute by itself: the hall draws the neighbours', the player's own stands in front with medals in it */
export function chute(): T.Mesh {
  const parts = chuteParts().map((g) => {
    const flat = g.index ? g.toNonIndexed() : g;
    flat.deleteAttribute('uv');
    return flat;
  });
  const m = new T.Mesh(mergeGeometries(parts), chuteMaterial());
  m.name = 'LENDER.chute';
  return m;
}

/** One unit, without its chute. The group's origin is its upper corner next to the machine; parts share few materials, for merging. */
export function lender(look: HallLook): T.Group {
  const medal = look.medals;
  const { w, screen } = medal ? LENDER.medal : LENDER.card;
  const unit = new T.Group();
  const gloss = new T.MeshPhysicalMaterial({ color: '#0c0d10', roughness: 0.16, clearcoat: 0.8, clearcoatRoughness: 0.06 });
  const satin = new T.MeshStandardMaterial({ color: '#17181c', roughness: 0.5 });
  const pit = new T.MeshStandardMaterial({ color: '#020203', roughness: 1 });
  const steel = new T.MeshStandardMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.22 });
  const smoke = new T.MeshPhysicalMaterial({ color: '#15171c', roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, side: T.DoubleSide });
  const lampOn = new T.MeshBasicMaterial({ color: new T.Color(look.lamp).lerp(new T.Color('#ffffff'), 0.12).multiplyScalar(1.7), vertexColors: true });
  const blue = new T.MeshBasicMaterial({ color: new T.Color('#49a6ff').multiplyScalar(1.7) });
  const green = new T.MeshBasicMaterial({ color: new T.Color('#3be08a').multiplyScalar(1.8) });
  const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const o = new T.Mesh(m === lampOn ? frosted(g) : g, m);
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
    word(g, 'カ ー ド', 93, 227, 4.8, ink, 'center', Math.PI / 2);
    going(77.6, 271, 0.9);
    g.strokeStyle = '#59a8ff';
    g.lineWidth = 0.9;
    for (const r of [3, 5.6, 8.2]) (g.beginPath(), g.arc(77.6, 301, r, -2.3, -0.84), g.stroke());
    word(g, 'タッチ', 77.6, 307, 3.8, ink);
    word(g, 'メダル払出口', 50, 454.5, 4.6, ink);
    slab(g, 12, 700, 76, 66, 1.6, '#ece9df');
    slab(g, 12, 700, 76, 12, 1.6, look.seat);
    word(g, 'ご利用方法', 50, 706.4, 6, '#ffffff');
    ['① 紙幣を入れてください', '② 貸出を押してください', '③ メダルは下の皿へ出ます', '　 係員は呼出でどうぞ'].forEach((t, i) => word(g, t, 15, 720 + i * 8, 5, '#2c2a26', 'left'));
    word(g, '18歳未満の方の遊技はお断りします', 50, 757, 4, '#a3242c');
  } else {
    word(g, '紙幣投入口', 22, 52, 5.2, ink);
    going(22, 64, 0.8);
    word(g, '1000 2000', 22, 181.4, 3.5, '#9aa0ad');
    word(g, '5000 10000', 22, 185.6, 3.5, '#9aa0ad');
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
  const { x: sx, y: sy, turn, body } = panel(medal);
  const [tipX, tipZ] = tipOf(medal);
  const wedge = (m: T.Material, from: number, to: number) => add(wedgeShape(medal, from, to), m, 0, 0, 0);
  const [top, low] = [sy - 26, sy + screen.h + (medal ? 62 : 34)];
  wedge(lampOn, top, sy - 7);
  wedge(gloss, sy - 6.4, low);
  // the way the wedge grows out of the plate above and below
  block(satin, sx, top - 8, 0, body - 4, 9, 10, 3);
  block(satin, sx, low - 1, 0, body - 4, 9, 10, 3);
  const still = Object.assign(document.createElement('canvas'), { width: 324, height: 570 });
  const sg = still.getContext('2d')!;
  sg.scale(6, 6);
  drawScreen(sg, look, { balance: 0, lent: 0, rate: 50, state: 'ready', out: 0, touched: null });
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
  const mouth = ({ x, y, len, upright }: Slot, light: T.Material) => {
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
    mouth(SLOTS.medal.note, green);
    for (let i = 0; i < 3; i++) disc(green, 42 + i * 8, 52, 2.6, 1.4, 1.2, 0.9);
    mouth(SLOTS.medal.card, blue);
  } else {
    mouth(SLOTS.card.note, green);
    mouth(SLOTS.card.card, blue);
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
    // --- the hopper's housing: a round-fronted column with a deep mouth, and a smoked hood over its shoulders
    const column = (m: T.Material, width: number, depth: number, r: number, from: number, to: number) => {
      const o = new T.Shape();
      const h = width / 2;
      o.moveTo(-h, -2);
      o.lineTo(-h, depth - r);
      o.bezierCurveTo(-h, depth - r * 0.42, -h + r * 0.42, depth, -h + r, depth);
      o.lineTo(h - r, depth);
      o.bezierCurveTo(h - r * 0.42, depth, h, depth - r * 0.42, h, depth - r);
      o.lineTo(h, -2);
      o.closePath();
      const e = new T.ExtrudeGeometry(o, { depth: to - from - 2.4, bevelSize: 1.2, bevelOffset: -1.2, bevelThickness: 1.2, bevelSegments: 3, curveSegments: 14 });
      e.rotateX(Math.PI / 2);
      return add(e, m, 50, from + 1.2, 0);
    };
    column(satin, 88, 40, 12, 462, 484);
    column(gloss, 74, 62, 26, 484.6, 590);
    for (const s of [0, 1]) block(gloss, s ? 75 : 13, 588, 0, 12, 66, 58, 4);
    block(pit, 24, 588, 0, 52, 66, 14, 1); // the throat
    for (const s of [0, 1]) block(pit, s ? 74.4 : 24.6, 590, 0, 1, 62, 54, 0.4);
    block(satin, 24, 632, 12, 52, 22, 42, 2); // what the chute lies on
    column(gloss, 74, 62, 14, 652, 668);
    block(satin, 22, 667, 0, 56, 14, 30, 5);
    const guard = new T.CylinderGeometry(46, 43, 60, 48, 1, true, -Math.PI / 2, Math.PI);
    guard.scale(1, 1, 1.62);
    add(guard, smoke, 50, 508, 2);
    for (const [y, r] of [[478, 46], [538, 43]]) {
      const rim = new T.TorusGeometry(r, 1.3, 8, 48, Math.PI);
      rim.rotateX(Math.PI / 2);
      rim.scale(1, 1, 1.62);
      add(rim, gloss, 50, y, 2);
    }
    for (const x of [18, 82]) disc(steel, x, 646, 57.4, 2.6, 2.1, 1.4);
  }
  return unit;
}

/** a note's face, with a pattern of our own: nothing of a real one but its size */
function noteFace() {
  const c = Object.assign(document.createElement('canvas'), { width: 304, height: 600 });
  const g = c.getContext('2d')!;
  g.scale(4, 4);
  slab(g, 0, 0, 76, 150, 0, '#dfe6e4', '#d3dcdc');
  g.lineWidth = 0.25;
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = i % 2 ? '#5f87a855' : '#7aa39a55';
    g.beginPath();
    for (let y = 6; y <= 144; y += 2) g.lineTo(38 + 30 * Math.sin(y / 17 + i * 0.24) * Math.cos(y / 61), y);
    g.stroke();
  }
  g.strokeStyle = '#5b7f9c';
  g.lineWidth = 0.7;
  g.strokeRect(4, 4, 68, 142);
  slab(g, 24, 52, 28, 46, 14, '#eef2ef', '#e3eae8', '#8fa9b8');
  for (const [x, y, turn] of [[14, 20, 0], [62, 130, Math.PI]] as const) word(g, '1000', x + (turn ? -4 : 4), y, 7.5, '#3f6482', 'center', turn);
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** The player's own unit: its panel is live and it can be pressed. Everything else of it is part of the hall. */
export interface LiveLender {
  group: T.Group;
  /** what the player presses: the note slot, and 貸出, 返却 and 呼出 on the panel */
  slot: T.Object3D;
  lend: T.Object3D;
  back: T.Object3D;
  call: T.Object3D;
  show(v: LenderView): void;
  move(t: number, m: LenderMotion): void;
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
  const back = field('LENDER.back', 1, 67, 26, 14.5);
  const call = field('LENDER.call', 27, 67, 26, 14.5);
  group.add(face, slot);
  if (medal) group.add(chute());

  // --- what goes in and comes out: the hall's depths hide the part that is inside the unit
  const { note: noteSlot, card: cardSlot } = medal ? SLOTS.medal : SLOTS.card;
  const into = (o: T.Object3D, s: Slot) => {
    const at = new T.Group();
    if (s.upright) at.position.set(s.x + 8, -(s.y + s.len / 2), 0), (at.rotation.z = Math.PI / 2);
    else at.position.set(s.x + s.len / 2, -(s.y + 8), 0);
    at.add(o);
    group.add(at);
  };
  const sheet = new T.PlaneGeometry(76, 150, 1, 14).rotateX(-Math.PI / 2).translate(0, 0, 75);
  for (let i = 0, p = sheet.attributes.position; i < p.count; i++) p.setY(i, -9 * (p.getZ(i) / 150) ** 2); // held at its end, it sags
  sheet.computeVertexNormals();
  const note = new T.Mesh(sheet, new T.MeshStandardMaterial({ map: noteFace(), roughness: 0.85, side: T.DoubleSide, transparent: true }));
  note.name = 'LENDER.note';
  const cardFace = Object.assign(document.createElement('canvas'), { width: 216, height: 344 });
  const cg = cardFace.getContext('2d')!;
  cg.scale(4, 4);
  slab(cg, 0, 0, 54, 86, 0, look.seat, look.box);
  slab(cg, 6, 10, 42, 13, 2, '#ffffffd8');
  word(cg, 'ご遊技カード', 27, 16.8, 5.6, '#22242a');
  cg.fillStyle = '#ffffff';
  cg.beginPath();
  cg.moveTo(20, 66), cg.lineTo(34, 66), cg.lineTo(27, 77);
  cg.fill();
  const cardMap = new T.CanvasTexture(cardFace);
  cardMap.colorSpace = T.SRGBColorSpace;
  const card = new T.Mesh(new T.BoxGeometry(54, 0.8, 86).translate(0, 0, 43), new T.MeshPhysicalMaterial({ map: cardMap, roughness: 0.3, clearcoat: 0.6, transparent: true }));
  card.name = 'LENDER.card';
  into(note, noteSlot);
  into(card, cardSlot);
  // --- lights over the ones the hall shows at rest
  const light = (g: T.BufferGeometry, color: string) => {
    const m = new T.Mesh(frosted(g), new T.MeshBasicMaterial({ color, vertexColors: true, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    m.userData.color = new T.Color(color);
    group.add(m);
    return m;
  };
  const bar = ({ x, y, len, upright }: Slot) =>
    (upright ? new T.BoxGeometry(1.5, len - 6, 10.6).translate(x + 10.1, -(y + len / 2), 6.2) : new T.BoxGeometry(len - 6, 1.5, 10.6).translate(x + len / 2, -(y + 10.1), 6.2));
  const noteLight = light(bar(noteSlot), '#3be08a');
  const cardLight = light(bar(cardSlot), '#49a6ff');
  const { y: sy } = panel(medal);
  const shoulder = light(wedgeShape(medal, sy - 26, sy - 7, 0.3), look.lamp);
  const head = medal ? null : light(new RoundedBoxGeometry(LENDER.card.w - 2, 35.4, 25.4, 3, 4).translate(LENDER.card.w / 2, -19.5, -7.3), look.lamp);
  const moving = [note, card, noteLight, cardLight, shoulder, ...(head ? [head] : [])];
  for (const m of moving) m.visible = false;
  /** a light at strength k, a little whiter than its colour; dark at 0 */
  const glow = (m: T.Mesh | null, k: number) => {
    if (!m) return;
    m.visible = true;
    (m.material as T.MeshBasicMaterial).color.copy(m.userData.color as T.Color).lerp(WHITE, 0.12).multiplyScalar(0.08 + 2.2 * k);
  };
  const { smoothstep } = T.MathUtils;

  let last = '';
  return {
    group,
    slot,
    lend,
    back,
    call,
    show(v) {
      const key = JSON.stringify(v);
      if (key === last) return;
      last = key;
      drawScreen(g, look, v);
      tex.image.data = g.getImageData(0, 0, w, h).data;
      tex.needsUpdate = true;
    },
    move(t, m) {
      for (const o of moving) o.visible = false;
      const reading = m.note >= 0 && m.note < NOTE_MS;
      if (reading) {
        // offered by hand, then drawn in by the rollers at one speed
        const offered = smoothstep(m.note, 0, 260);
        const z = m.note < 300 ? 70 - 58 * offered : 12 - 0.42 * (m.note - 300);
        note.visible = z > -146;
        note.position.z = z;
        (note.material as T.MeshStandardMaterial).opacity = smoothstep(m.note, 0, 140);
        glow(noteLight, Math.floor(m.note / 110) % 2);
      }
      if (m.card >= 0 && m.card < CARD_MS) {
        // the slot holds it out by its end until it is taken
        const taken = smoothstep(m.card, CARD_MS - 420, CARD_MS);
        card.visible = true;
        card.position.z = -78 + 44 * smoothstep(m.card, 0, 420) + 120 * taken;
        (card.material as T.MeshPhysicalMaterial).opacity = 1 - smoothstep(taken, 0.45, 1);
        glow(cardLight, taken ? 0.6 : Math.floor(m.card / 160) % 2);
      }
      if (m.lending) for (const o of [shoulder, head]) glow(o, 0.55 + 0.45 * Math.cos(t / 95));
    },
  };
}
const WHITE = new T.Color('#ffffff');
