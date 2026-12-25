import * as T from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { HallLook } from './hall.ts';
import { chuteParts } from './lender-chute.ts';
import { paperNote } from './lender-note.ts';
import { atRest, drawScreen, drawTicker, type LenderKey, type LenderView, panelKeys, type Pen, say, SCREEN, slab, word } from './lender-screen.ts';
import { CARD, NOTE } from './lender-sound.ts';

/**
 * The unit beside each machine that takes notes and lends medals. Three kinds, by what makers publish and
 * share (docs/research/hall.md): 100 × 810 mm with a jointed spout for machines with medals, and 44 × 809 mm
 * without one for medalless machines and for pachinko, whose own parts stand in the photographs (tools/blender/hall.py). Modules, places and proportions are common; faces and words are our own.
 * Its own millimetres: x from the side at the machine it serves, y down from its top, z out of its front.
 */
export const LENDER = {
  medal: { w: 100, screen: { w: 54, h: 95 } },
  card: { w: 44, screen: { w: 58, h: 103 } },
} as const;
const HEIGHT = 797;

/** what moves on it: ms since the note was offered and since the card came out (outside their time: at rest) */
export interface LenderMotion {
  note: number;
  card: number;
  lending: boolean;
}
/** ms from the note at the slot to its value on the panel, and how long the card takes to be given back */
export const NOTE_MS = NOTE.end;
export const CARD_MS = CARD.end;

const PX = 5;
/**
 * A liquid crystal under glass: its black is never quite black, its light falls off toward the edges, and seen from the
 * side it fades and turns bluish. `front`: drawn over the picture that the hall holds.
 */
function crystal(map: T.Texture, front = false) {
  const m = new T.MeshBasicMaterial({ map, color: new T.Color().setScalar(LIGHTS[1]), ...(front ? { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 } : {}) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vFace;').replace('#include <project_vertex>', `#include <project_vertex>
      vFace = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFace;').replace('#include <map_fragment>', `#include <map_fragment>
      vec2 rim = smoothstep(0.0, 0.09, vMapUv) * smoothstep(0.0, 0.05, 1.0 - vMapUv);
      float turned = 1.0 - smoothstep(0.25, 0.95, vFace);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(0.86, 0.95, 1.1), 0.35 * turned) * (1.0 - 0.3 * turned);
      diffuseColor.rgb = (diffuseColor.rgb + vec3(0.006, 0.0075, 0.011)) * (0.86 + 0.14 * rim.x * rim.y);`);
  };
  m.customProgramCacheKey = () => 'lender-crystal';
  return m;
}
/** the three steps of its backlight */
const LIGHTS = [0.42, 0.85, 1.25];

/** the unit with a hopper for medals, the narrow one of medalless machines, and the narrow one that lends balls */
type Kind = 'medal' | 'card' | 'ball';
const kindOf = (look: HallLook): Kind => (look.medals ? 'medal' : look.balls ? 'ball' : 'card');
/** where the touch panel sits: the middle of its left edge, its height and how far it turns to the player */
const PANELS = { medal: { x: 4, z: 20, y: 141, turn: 0.46, body: 60 }, card: { x: 3, z: 8, y: 222, turn: 0.86, body: 38 } };
const panel = (kind: Kind) => PANELS[kind === 'medal' ? kind : 'card'];
/** the ball unit stands at the left of its machine and turns its panel the other way: the wedge is the card unit's mirrored */
const flip = (kind: Kind, x: number, wide = 0) => (kind === 'ball' ? LENDER.card.w - x - wide : x);
/** which way the panel is turned, about the upright */
const turned = (kind: Kind) => (kind === 'ball' ? -1 : 1) * panel(kind).turn;

/** the panel's plane, for the picture that never changes and for the live one of the player's own unit */
function place(o: T.Object3D, kind: Kind, forward: number) {
  const { screen } = kind === 'medal' ? LENDER.medal : LENDER.card;
  const { x, y, z } = panel(kind);
  const turn = turned(kind);
  const across = new T.Vector3(Math.cos(turn), 0, Math.sin(turn));
  const out = new T.Vector3(-Math.sin(turn), 0, Math.cos(turn));
  o.position.set(flip(kind, x), -(y + screen.h / 2), z).addScaledVector(across, (screen.w / 2 + 3) * Math.sign(turn)).addScaledVector(out, forward);
  o.rotation.y = -turn;
}

/** what shines through a milky cover: a few LEDs behind it, dimmer toward its rim. Laid over each lamp from end to end */
let lit: T.CanvasTexture | null = null;
function ledMap() {
  if (lit) return lit;
  const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 });
  const g = c.getContext('2d')!;
  g.fillStyle = '#6a6a6a';
  g.fillRect(0, 0, 128, 128);
  for (const x of [22, 64, 106]) {
    const p = g.createRadialGradient(x, 64, 0, x, 64, 62);
    p.addColorStop(0, '#ffffff');
    p.addColorStop(0.28, '#e2e2e2c0');
    p.addColorStop(1, '#8a8a8a00');
    g.fillStyle = p;
    g.fillRect(0, 0, 128, 128);
  }
  for (const [x0, y0, x1, y1] of [[0, 0, 0, 26], [0, 128, 0, 102], [0, 0, 14, 0], [128, 0, 114, 0]]) {
    const p = g.createLinearGradient(x0, y0, x1, y1);
    p.addColorStop(0, '#20202090');
    p.addColorStop(1, '#20202000');
    g.fillStyle = p;
    g.fillRect(0, 0, 128, 128);
  }
  lit = new T.CanvasTexture(c);
  lit.colorSpace = T.SRGBColorSpace;
  return lit;
}
/** lays `ledMap` over a lamp, along the longer of its two visible sides */
function frosted(g: T.BufferGeometry) {
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const at = g.attributes.position;
  const uv = new Float32Array(at.count * 2);
  const [w, h] = [max.x + max.z - min.x - min.z, max.y - min.y];
  for (let i = 0; i < at.count; i++) {
    const u = (at.getX(i) + at.getZ(i) - min.x - min.z) / w;
    const v = (at.getY(i) - min.y) / h;
    uv.set(w > h ? [u, v] : [v, u], 2 * i);
  }
  return g.setAttribute('uv', new T.BufferAttribute(uv, 2));
}
/** moulded black plastic that hands and notes have gone over: streaks, prints and hairlines in its gloss */
let handled: T.CanvasTexture | null = null;
function wearMap() {
  if (handled) return handled;
  const c = Object.assign(document.createElement('canvas'), { width: 256, height: 1024 });
  const g = c.getContext('2d')!;
  let seed = 5;
  const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  g.fillStyle = '#5a5a5a';
  g.fillRect(0, 0, 256, 1024);
  for (let i = 0; i < 90; i++) {
    const [x, y, q] = [r() * 256, r() * 1024, 10 + 46 * r()];
    const p = g.createRadialGradient(x, y, 0, x, y, q);
    const v = r() < 0.6 ? '190,190,190' : '30,30,30';
    p.addColorStop(0, `rgba(${v},0.32)`);
    p.addColorStop(1, `rgba(${v},0)`);
    g.fillStyle = p;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  // wiped with a cloth, up and down
  for (let i = 0; i < 420; i++) {
    const [x, y, l] = [r() * 256, r() * 1024, 30 + 160 * r()];
    g.strokeStyle = r() < 0.7 ? '#c8c8c8' : '#202020';
    g.globalAlpha = 0.03 + 0.09 * r();
    g.lineWidth = 0.6 + 2.4 * r() ** 3;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + 14 * (r() - 0.5), y + l / 2, x + 22 * (r() - 0.5), y + l);
    g.stroke();
  }
  // finger marks
  for (let i = 0; i < 16; i++) {
    g.save();
    g.translate(30 + r() * 196, 60 + r() * 520);
    g.rotate((r() - 0.5) * 1.2);
    g.globalAlpha = 0.16;
    g.strokeStyle = '#e8e8e8';
    g.lineWidth = 1;
    for (let k = 1; k < 9; k++) (g.beginPath(), g.ellipse(0, 0, k * 1.7, k * 2.3, 0, 0.3 * r(), 5.6 + 0.6 * r()), g.stroke());
    g.restore();
  }
  handled = new T.CanvasTexture(c);
  handled.wrapS = T.RepeatWrapping;
  handled.anisotropy = 4;
  return handled;
}
const tipOf = (kind: Kind): [number, number] => {
  const { x, z, turn } = panel(kind);
  const long = (kind === 'medal' ? LENDER.medal : LENDER.card).screen.w + 6;
  return [x + long * Math.cos(turn), z + long * Math.sin(turn)];
};
/** a slice of the wedge that carries the panel, between two heights */
function wedgeShape(kind: Kind, from: number, to: number, grow = 0) {
  const { x, z, body } = panel(kind);
  const [tipX, tipZ] = tipOf(kind);
  const X = (at: number) => flip(kind, at);
  const o = new T.Shape();
  // seen from above: x across, y out of the front
  o.moveTo(X(x - grow), -2);
  o.lineTo(X(x - grow), z + grow);
  o.lineTo(X(tipX), tipZ + grow);
  o.quadraticCurveTo(X(tipX + 5 + grow), tipZ + 1 + grow, X(tipX + 5 + grow), tipZ - 5);
  o.lineTo(X(Math.max(tipX + 5 + grow, x + body)), -2);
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
const chuteMaterial = () => new T.MeshPhysicalMaterial({ color: '#101115', roughness: 0.3, clearcoat: 0.4, clearcoatRoughness: 0.16, vertexColors: true });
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
  const kind = kindOf(look);
  const medal = kind === 'medal';
  const { w, screen } = medal ? LENDER.medal : LENDER.card;
  const unit = new T.Group();
  const wear = wearMap();
  const gloss = new T.MeshPhysicalMaterial({ color: '#101115', roughness: 0.55, roughnessMap: wear, clearcoat: 0.85, clearcoatRoughness: 0.3, clearcoatRoughnessMap: wear });
  const sheet = new T.MeshPhysicalMaterial({ color: '#a9acae', roughness: 0.46, metalness: 0.35 });
  const rubber = new T.MeshPhysicalMaterial({ color: '#2b2c2f', roughness: 0.95 });
  const pane = new T.MeshPhysicalMaterial({ color: '#05060a', transparent: true, opacity: 0.1, roughness: 0.12, roughnessMap: wear, clearcoat: 1, clearcoatRoughness: 0.2, clearcoatRoughnessMap: wear, depthWrite: false });
  const satin = new T.MeshPhysicalMaterial({ color: '#17181c', roughness: 0.5 });
  const pit = new T.MeshPhysicalMaterial({ color: '#020203', roughness: 1 });
  const steel = new T.MeshPhysicalMaterial({ color: '#b4b6bb', metalness: 1, roughness: 0.22 });
  const smoke = new T.MeshPhysicalMaterial({ color: '#15171c', roughness: 0.08, transparent: true, opacity: 0.42, clearcoat: 1, clearcoatRoughness: 0.04, side: T.DoubleSide });
  /** milk-white plastic with LEDs behind it */
  const milk = (color: string, strength: number) => new T.MeshPhysicalMaterial({ color: '#8d9092', roughness: 0.38, clearcoat: 0.5, clearcoatRoughness: 0.12, emissive: new T.Color(color).lerp(new T.Color('#ffffff'), 0.1), emissiveMap: ledMap(), emissiveIntensity: strength });
  const lampOn = milk(look.lamp, 1.15);
  // thin light guides, lit evenly
  const blue = new T.MeshBasicMaterial({ color: new T.Color('#49a6ff').multiplyScalar(1.5) });
  const green = new T.MeshBasicMaterial({ color: new T.Color('#3be08a').multiplyScalar(1.5) });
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
  // black at the front, bare painted steel behind it, folded and held by countersunk screws
  block(satin, 0, 0, -20, w, HEIGHT, 20, 1.5);
  block(sheet, 0.4, 0.5, -282, w - 0.8, HEIGHT - 1, 263, 0.8);
  for (const s of [0, 1]) {
    for (const y of [36, 214, 392, 570, 748]) {
      const o = disc(steel, s ? w - 0.5 : 0.5, y, -31, 2.9, 2.3, 0.7);
      o.rotation.set(0, 0, s ? -Math.PI / 2 : Math.PI / 2);
    }
    for (const y of [125, 300, 480, 660]) block(pit, s ? w - 0.45 : -0.05, y, -44, 0.5, 0.7, 24, 0.1);
  }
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
  /** a word in a fine rounded frame, as makers print them */
  const capsule = (t: string, x: number, y: number, size: number, bw: number, bh: number, turn = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.strokeStyle = ink;
    g.lineWidth = 0.45;
    g.beginPath();
    g.roundRect(-bw / 2, -bh / 2, bw, bh, bh / 2);
    g.stroke();
    word(g, t, 0, 0.2, size, ink);
    g.restore();
  };
  /** a card going into a slot at its left */
  const cardIcon = (x: number, y: number, k: number) => {
    g.save();
    g.translate(x, y);
    g.scale(k, k);
    g.strokeStyle = g.fillStyle = ink;
    g.lineWidth = 0.7;
    g.beginPath();
    g.roundRect(-3, -4, 11, 8, 1);
    g.stroke();
    g.fillRect(-3, -2.4, 11, 1.7);
    g.fillRect(-8.6, -6, 0.9, 12);
    g.beginPath();
    g.moveTo(-4, 0), g.lineTo(-6.6, -1.8), g.lineTo(-6.6, 1.8);
    g.fill();
    g.restore();
  };
  /** a stuck-on label: its own paper, a little lifted at the edge */
  const label = (x: number, y: number, bw: number, bh: number, fill: string) => {
    slab(g, x + 0.3, y + 0.4, bw, bh, 0.8, '#00000090');
    slab(g, x, y, bw, bh, 0.7, fill);
  };
  /** the maker's plate: a type of our own and a bar code that says nothing */
  const plate = (x: number, y: number, bw: number) => {
    label(x, y, bw, 11, '#c9cbcd');
    word(g, 'LND-100', x + bw / 2, y + 2.8, 2.7, '#22242a');
    g.fillStyle = '#15161a';
    for (let i = 0, at = x + 2; at < x + bw - 2.4; i++) {
      const t = 0.25 + 0.25 * ((i * 7) % 3);
      g.fillRect(at, y + 4.8, t, 3.6);
      at += t + 0.25 + 0.22 * ((i * 5) % 3);
    }
    word(g, 'DC24V 2.5A', x + bw / 2, y + 9.7, 1.6, '#22242a');
  };
  // where notes, cards and keys have scraped
  let seed = 11;
  const r = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const scuffs = (x: number, y: number, bw: number, bh: number, n: number, flat: number) => {
    for (let i = 0; i < n; i++) {
      const a = (r() - 0.5) * flat;
      const l = 2 + 16 * r() ** 2;
      const [px, py] = [x + r() * bw, y + r() * bh];
      g.strokeStyle = `rgba(190,194,204,${0.03 + 0.1 * r() ** 3})`;
      g.lineWidth = 0.05 + 0.07 * r();
      g.beginPath();
      g.moveTo(px, py);
      g.lineTo(px + l * Math.cos(a), py + l * Math.sin(a));
      g.stroke();
    }
  };
  if (medal) {
    scuffs(8, 46, 80, 14, 150, 0.5);
    scuffs(36, 368, 28, 32, 46, 6);
    scuffs(66, 200, 20, 60, 26, 3);
    word(g, '紙幣', 50, 62, 6, ink);
    word(g, '1000 2000 5000 10000', 50, 70.5, 4.4, '#9aa0ad');
    going(50, 86, 1.1);
    capsule('カード', 93.4, 227, 4.2, 22, 6.4, Math.PI / 2);
    cardIcon(78.6, 271, 0.95);
    label(64, 96, 30, 9, '#f2f4f7');
    slab(g, 64, 96, 30, 3.6, 0.7, '#1d5fae');
    word(g, '新紙幣対応', 79, 98, 2.6, '#ffffff');
    word(g, '硬貨は使えません', 79, 102.4, 2.7, '#23262d');
    plate(6, 424, 24);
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
    word(g, kind === 'ball' ? '再プレイ' : '呼出', 22, 477, 5, ink);
    word(g, 'カード挿入口', 22, 613, 5, ink);
    cardIcon(22, 624, 0.8);
    scuffs(6, 78, 32, 100, 60, 3);
    scuffs(12, 758, 20, 20, 30, 6);
    label(7, 424, 30, 8, '#f2f4f7');
    word(g, '新紙幣対応', 22, 426.6, 2.8, '#1d5fae');
    word(g, '硬貨は使えません', 22, 430, 2.6, '#23262d');
    plate(9, 784, 26);
    word(g, '18歳未満お断り', 22, 730, 4.4, '#9aa0ad');
  }
  const print = new T.CanvasTexture(c);
  print.colorSpace = T.SRGBColorSpace;
  print.anisotropy = 8;
  add(new T.PlaneGeometry(w, HEIGHT), new T.MeshPhysicalMaterial({ map: print, transparent: true, roughness: 0.6, depthWrite: false, emissive: '#ffffff', emissiveMap: print, emissiveIntensity: 0.12 }), w / 2, HEIGHT / 2, 3.25);

  // --- touch panel: a wedge that turns its face to the player, with the status lamp as its shoulder
  const { x: sx, y: sy, body } = panel(kind);
  const turn = turned(kind);
  const [tipX, tipZ] = tipOf(kind);
  const wedge = (m: T.Material, from: number, to: number) => add(wedgeShape(kind, from, to), m, 0, 0, 0);
  const [top, low] = [sy - 26, sy + screen.h + (medal ? 62 : 34)];
  wedge(lampOn, top, sy - 7);
  wedge(gloss, sy - 6.4, low);
  // the way the wedge grows out of the plate above and below
  block(satin, flip(kind, sx, body - 4), top - 8, 0, body - 4, 9, 10, 3);
  block(satin, flip(kind, sx, body - 4), low - 1, 0, body - 4, 9, 10, 3);
  const still = Object.assign(document.createElement('canvas'), { width: SCREEN.w * SCREEN.px, height: SCREEN.h * SCREEN.px });
  const sg = still.getContext('2d')!;
  sg.scale(SCREEN.px, SCREEN.px);
  drawScreen(sg, look, atRest(kind === 'ball' ? 250 : 46));
  drawTicker(sg, 1, SCREEN.tickerY + SCREEN.tickerH / 2);
  const pic = new T.CanvasTexture(still);
  pic.colorSpace = T.SRGBColorSpace;
  const glass = add(new T.PlaneGeometry(screen.w, screen.h), crystal(pic), 0, 0, 0);
  place(glass, kind, 1.4);
  /** something on the wedge's face, by its distance from the panel's middle */
  const onFace = (geometry: T.BufferGeometry, m: T.Material, dx: number, dy: number, out: number, round = false) => {
    const o = add(geometry, m, 0, 0, 0);
    place(o, kind, out);
    o.position.x += dx * Math.cos(turn);
    o.position.z += dx * Math.sin(turn);
    o.position.y -= dy;
    if (round) o.rotation.set(Math.PI / 2, 0, turn, 'XYZ');
    return o;
  };
  // the picture lies behind one dark pane that reaches over the whole face
  const long = medal ? 47 : 12;
  onFace(new RoundedBoxGeometry(screen.w + 5, screen.h + 5 + long, 1.2, 3, 0.55), gloss, 0, long / 2, 0.7);
  onFace(new T.PlaneGeometry(screen.w + 4, screen.h + 4 + long), pane, 0, long / 2, 1.6).renderOrder = 2;
  if (medal) {
    // legends that light up in the pane, for when the panel fails, and the speaker of its voice
    onFace(new T.PlaneGeometry(56, 14), new T.MeshBasicMaterial({ map: legends(), transparent: true, depthWrite: false }), 0, screen.h / 2 + 12, 1.45);
    for (let i = 0; i < 9; i++) for (let j = 0; j < 4; j++) onFace(new T.CircleGeometry(0.95, 10), pit, -16 + i * 4, screen.h / 2 + 27 + j * 4, 1.72);
  }
  // light along the panel's outer edge, seen from the aisle
  const strip = add(new RoundedBoxGeometry(2.6, screen.h * 0.86, 2.6, 3, 1.2), lampOn, flip(kind, tipX + 5.6), sy + screen.h / 2, tipZ - 4);
  strip.rotation.y = 0.3 * Math.sign(turn);

  /** a mouth: two lips that lead in, the dark slit between, a line of light along it */
  const mouth = ({ x, y, len, upright }: Slot, light: T.Material, rollers: boolean) => {
    const bar = (m: T.Material, off: number, thick: number, deep: number, inset = 0, r = 2, from = 1) =>
      upright ? block(m, x + off, y + inset, from, thick, len - 2 * inset, deep, r) : block(m, x + inset, y + off, from, len - 2 * inset, thick, deep, r);
    bar(satin, -1.5, 19, 4.4, -2.5, 2.2);
    bar(gloss, 0, 5.4, 11);
    bar(pit, 5, 6, 3.4, 1.5, 0.4);
    if (rollers) {
      // the first pair of rollers, just inside: rubber on a steel axle
      const mid = 6.3; // above the sheet they draw in
      const roll = (m: T.Material, along: number, l: number, q: number) => {
        const o = add(new T.CylinderGeometry(q, q, l, 20), m, upright ? x + mid : x + along, upright ? y + along : y + mid, 4.2);
        if (!upright) o.rotation.z = Math.PI / 2;
      };
      roll(steel, len / 2, len - 6, 1.1);
      for (const k of [0.2, 0.5, 0.8]) roll(rubber, len * k, 11, 2.2);
    }
    // the far lip stands out as a shelf, cut away in the middle for the thumb that pushes the note in
    const half = len / 2;
    const [d, notch] = upright ? (rollers ? [12.5, 8] : [12, 7]) : [17.5, 9];
    const o = new T.Shape();
    o.moveTo(-half, 0);
    o.lineTo(-half, d - 3);
    o.quadraticCurveTo(-half, d, -half + 3, d);
    o.lineTo(-notch * 1.9, d);
    o.bezierCurveTo(-notch * 1.2, d, -notch * 1.1, d - 5.5, 0, d - 5.5);
    o.bezierCurveTo(notch * 1.1, d - 5.5, notch * 1.2, d, notch * 1.9, d);
    o.lineTo(half - 3, d);
    o.quadraticCurveTo(half, d, half, d - 3);
    o.lineTo(half, 0);
    o.closePath();
    const shelf = new T.ExtrudeGeometry(o, { depth: 3, bevelSize: 1, bevelOffset: -1, bevelThickness: 1.1, bevelSegments: 4, curveSegments: 12 });
    shelf.rotateX(Math.PI / 2);
    if (upright) shelf.rotateZ(Math.PI / 2);
    add(shelf, gloss, upright ? x + 11.6 : x + half, upright ? y + half : y + 11.6, 1);
    bar(light, 9.6, 1.1, 10, 3, 0.4);
    if (upright) bar(light, 16.2, 0.9, 4.6, 6, 0.4); // and outside, for those who stand on that side
    for (const e of [0, len - 5]) upright ? block(gloss, x + 1, y + e, 1, 14, 5, 9.5, 1.6) : block(gloss, x + e, y + 1, 1, 5, 14, 9.5, 1.6);
  };
  if (medal) {
    mouth(SLOTS.medal.note, green, true);
    for (let i = 0; i < 3; i++) disc(green, 42 + i * 8, 52, 2.6, 1.4, 1.2, 0.9);
    mouth(SLOTS.medal.card, blue, false);
  } else {
    mouth(SLOTS.card.note, green, true);
    mouth(SLOTS.card.card, blue, false);
    // lamp on top, all round the head
    block(lampOn, 1.2, 2, -20, w - 2.4, 35, 25, 4);
    disc(steel, 22, 462, 3, 7.6, 7, 2.4);
    disc(gloss, 22, 462, 4, 5.8, 4.9, 4.4);
    if (kind === 'card') for (let i = 0; i < 7; i++) for (let j = 0; j < 22; j++) add(new T.CircleGeometry(0.9, 8), pit, 10 + i * 4, 492 + j * 4.6, 3.15);
  }
  const [keyX, keyY] = medal ? [50, 384] : [22, 768];
  {
    // lock of the service door: a turned collar and the round keyway of a tubular key
    const k = medal ? 1 : 0.78;
    disc(steel, keyX, keyY, 3, 10.4 * k, 9.4 * k, 3.2);
    disc(satin, keyX, keyY, 5.6, 7.6 * k, 7.6 * k, 0.8);
    disc(steel, keyX, keyY, 5, 7 * k, 6.6 * k, 2.4);
    disc(pit, keyX, keyY, 6.5, 4.7 * k, 4.7 * k, 1.1);
    disc(steel, keyX, keyY, 6, 3.1 * k, 2.9 * k, 1.8);
    block(pit, keyX - 0.7 * k, keyY - 6.1 * k, 6.7, 1.4 * k, 2 * k, 0.9, 0.2);
  }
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
  // one picture of wear over all of it, wherever its parts lie
  unit.traverse((o) => {
    if (!(o instanceof T.Mesh) || (o.material !== gloss && o.material !== pane)) return;
    o.updateMatrix();
    const { position } = o.geometry.attributes;
    const uv = new Float32Array(2 * position.count);
    const v = new T.Vector3();
    for (let i = 0; i < position.count; i++) {
      v.fromBufferAttribute(position as T.BufferAttribute, i).applyMatrix4(o.matrix);
      uv.set([(v.x + 0.7 * v.z) / 110, 1 + v.y / HEIGHT], 2 * i);
    }
    o.geometry.setAttribute('uv', new T.BufferAttribute(uv, 2));
  });
  return unit;
}

/** 貸出, 返却 and 呼出 in lit outline */
function legends() {
  const c = Object.assign(document.createElement('canvas'), { width: 448, height: 112 });
  const g = c.getContext('2d')!;
  g.scale(8, 8);
  for (const [i, [t, color]] of ([['貸出', '#54e08c'], ['返却', '#dfe6f2'], ['呼出', '#ffb04a']] as const).entries()) {
    const x = 28 + (i - 1) * 18;
    g.shadowColor = color;
    g.shadowBlur = 3;
    g.strokeStyle = color;
    g.lineWidth = 0.32;
    g.beginPath();
    g.roundRect(x - 7, 3, 14, 8, 1.6);
    g.stroke();
    g.shadowBlur = 1.5;
    say(g, t, x, 7.15, 4.2, color, { track: 0.25 });
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

/** The player's own unit: its panel is live and it can be pressed. Everything else of it is part of the hall. */
export interface LiveLender {
  group: T.Group;
  /** what the player presses: the note slot, the keys of the page that is shown, and the lit legends under it */
  slot: T.Object3D;
  keys: { obj: T.Object3D; key: LenderKey }[];
  show(v: LenderView): void;
  move(t: number, m: LenderMotion): void;
  /** draw the note and the card once, too small to see: the first note must not wait for its shader */
  prepare(draw: () => void | Promise<void>): Promise<void>;
}

export function liveLender(look: HallLook): LiveLender {
  const kind = kindOf(look);
  const medal = kind === 'medal';
  const { screen } = medal ? LENDER.medal : LENDER.card;
  const group = new T.Group();
  group.name = 'LENDER';
  const [w, h] = [SCREEN.w * SCREEN.px, SCREEN.h * SCREEN.px];
  const c = Object.assign(document.createElement('canvas'), { width: w, height: h });
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.scale(SCREEN.px, SCREEN.px);
  // pixels, not the canvas itself: uploading canvases during play stalls iOS (docs/research/rendering.md)
  const tex = new T.DataTexture(new Uint8ClampedArray(w * h * 4), w, h);
  tex.colorSpace = T.SRGBColorSpace;
  tex.flipY = true;
  tex.magFilter = T.LinearFilter;
  tex.minFilter = T.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  const face = new T.Mesh(new T.PlaneGeometry(screen.w, screen.h), crystal(tex, true));
  face.name = 'LENDER.screen';
  place(face, kind, 2.6);
  const slot = new T.Mesh(medal ? new T.BoxGeometry(96, 60, 24) : new T.BoxGeometry(42, 130, 24), new T.MeshBasicMaterial({ visible: false }));
  slot.name = 'LENDER.slot';
  slot.position.set(medal ? 50 : 22, medal ? -40 : -124, 10);
  const slotMaterial = slot.material;
  const keys: LiveLender['keys'] = [];
  const nowhere = new T.Vector3(0, 0, -1e5);
  /** one plane for each key there is, laid where the page shows it; those of other pages are far away */
  const fields = new Map<LenderKey, T.Mesh>();
  const lay = (v: LenderView) => {
    for (const o of fields.values()) o.position.copy(nowhere);
    for (const k of panelKeys(medal, v)) {
      let o = fields.get(k.key);
      if (!o) {
        o = new T.Mesh(new T.PlaneGeometry(1, 1), slotMaterial);
        o.name = `LENDER.${k.key}`;
        fields.set(k.key, o);
        group.add(o);
        keys.push({ obj: o, key: k.key });
      }
      place(o, kind, 3.4);
      o.translateX(((k.x + k.w / 2) / SCREEN.w - 0.5) * screen.w).translateY((0.5 - (k.y + k.h / 2) / SCREEN.h) * screen.h);
      o.scale.set(((k.w + 1) / SCREEN.w) * screen.w, ((k.h + 1) / SCREEN.h) * screen.h, 1);
      o.updateMatrixWorld();
    }
  };
  for (const page of ['menu', 'loans', 'light', 'guide', 'home'] as const) lay({ ...atRest(46), page });
  if (medal) for (const [i, key] of (['lend', 'back', 'call'] as const).entries()) {
    const k = new T.Mesh(new T.PlaneGeometry(15, 9), slotMaterial);
    k.name = `LENDER.key${i}`;
    place(k, kind, 3.4);
    k.translateX((i - 1) * 18).translateY(-(screen.h / 2 + 12));
    group.add(k);
    keys.push({ obj: k, key });
  }
  // the line of text runs on a strip of its own, so that the picture need not be made again for it
  const reel = Object.assign(document.createElement('canvas'), { width: 4096, height: 40 });
  const rg = reel.getContext('2d')!;
  rg.scale(SCREEN.px, SCREEN.px);
  const long = drawTicker(rg, 0, 0);
  rg.setTransform(1, 0, 0, 1, 0, 0);
  rg.clearRect(0, 0, 4096, 40);
  const fit = 4096 / (long * SCREEN.px);
  rg.fillStyle = '#020305';
  rg.fillRect(0, 0, 4096, 40);
  rg.scale(SCREEN.px * fit, SCREEN.px * (40 / (SCREEN.tickerH * SCREEN.px)));
  drawTicker(rg, 0, SCREEN.tickerH / 2);
  const line = new T.CanvasTexture(reel);
  line.colorSpace = T.SRGBColorSpace;
  line.wrapS = T.RepeatWrapping;
  line.repeat.x = SCREEN.w / long;
  line.anisotropy = 4;
  const ticker = new T.Mesh(new T.PlaneGeometry(screen.w, (SCREEN.tickerH / SCREEN.h) * screen.h), new T.MeshBasicMaterial({ map: line, color: new T.Color().setScalar(LIGHTS[1]), polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 }));
  place(ticker, kind, 2.7);
  ticker.translateY((0.5 - (SCREEN.tickerY + SCREEN.tickerH / 2) / SCREEN.h) * screen.h);
  group.add(ticker);
  // the pane in front of the live picture
  const glass = new T.Mesh(new T.PlaneGeometry(screen.w, screen.h), new T.MeshPhysicalMaterial({ color: '#05060a', transparent: true, opacity: 0.08, roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.08, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  place(glass, kind, 2.9);
  group.add(face, glass, slot);
  if (medal) group.add(chute());

  // --- what goes in and comes out: the hall's depths hide the part that is inside the unit
  const { note: noteSlot, card: cardSlot } = medal ? SLOTS.medal : SLOTS.card;
  const into = (o: T.Object3D, s: Slot, deep = 8) => {
    const at = new T.Group();
    if (s.upright) at.position.set(s.x + deep, -(s.y + s.len / 2), 0), (at.rotation.z = Math.PI / 2);
    else at.position.set(s.x + s.len / 2, -(s.y + deep), 0);
    at.add(o);
    group.add(at);
  };
  const note = paperNote('#3be08a', noteSlot.upright);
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
  into(note.group, noteSlot, 8.9);
  into(card, cardSlot);
  // --- lights over the ones the hall shows at rest
  const light = (g: T.BufferGeometry, color: string) => {
    const m = new T.Mesh(frosted(g), new T.MeshBasicMaterial({ color, map: ledMap(), polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
    m.userData.color = new T.Color(color);
    group.add(m);
    return m;
  };
  const bar = ({ x, y, len, upright }: Slot) =>
    (upright ? new T.BoxGeometry(1.5, len - 6, 10.6).translate(x + 10.1, -(y + len / 2), 6.2) : new T.BoxGeometry(len - 6, 1.5, 10.6).translate(x + len / 2, -(y + 10.1), 6.2));
  const noteLight = light(bar(noteSlot), '#3be08a');
  const cardLight = light(bar(cardSlot), '#49a6ff');
  const { y: sy } = panel(kind);
  // the milky lamps keep their own light: these only add to it
  const shoulder = light(wedgeShape(kind, sy - 26, sy - 7, 0.3), look.lamp);
  const head = medal ? null : light(new RoundedBoxGeometry(LENDER.card.w - 2, 35.4, 25.4, 3, 4).translate(LENDER.card.w / 2, -19.5, -7.3), look.lamp);
  for (const o of [shoulder, head]) if (o) Object.assign(o.material as T.Material, { blending: T.AdditiveBlending, transparent: true, depthWrite: false });
  const moving = [note.group, card, noteLight, cardLight, shoulder, ...(head ? [head] : [])];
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
    keys,
    show(v) {
      const key = JSON.stringify(v);
      if (key === last) return;
      last = key;
      drawScreen(g, look, v);
      lay(v);
      face.material.color.setScalar(LIGHTS[v.light]);
      ticker.material.color.setScalar(LIGHTS[v.light]);
      tex.image.data = g.getImageData(0, 0, w, h).data;
      tex.needsUpdate = true;
    },
    move(t, m) {
      line.offset.x = ((t / 1000) * 13) / long; // units a second
      for (const o of moving) o.visible = false;
      const reading = m.note >= 0 && m.note < NOTE_MS;
      if (reading) {
        note.group.visible = note.pose(m.note);
        // it waits lit, goes out while the note is read, and shows green when it is taken
        glow(noteLight, m.note < NOTE.feed + 40 ? 1 : m.note < NOTE.stack ? 0 : Math.floor((m.note - NOTE.stack) / 90) % 2 ? 0.25 : 1);
      }
      if (m.card >= 0 && m.card < CARD_MS) {
        // the slot holds it out by its end until it is taken
        const taken = smoothstep(m.card, CARD.taken, CARD.end);
        card.visible = true;
        card.position.z = -78 + 44 * smoothstep(m.card, 0, CARD.out) + 120 * taken;
        (card.material as T.MeshPhysicalMaterial).opacity = 1 - smoothstep(taken, 0.45, 1);
        glow(cardLight, taken ? 0.6 : Math.floor(m.card / 160) % 2);
      }
      if (m.lending) for (const o of [shoulder, head]) glow(o, 0.16 + 0.16 * Math.cos(t / 95));
    },
    async prepare(draw) {
      note.pose(100);
      for (const o of moving) (o.visible = true), o.scale.setScalar(1e-3);
      await draw();
      for (const o of moving) (o.visible = false), o.scale.setScalar(1);
    },
  };
}
const WHITE = new T.Color('#ffffff');
