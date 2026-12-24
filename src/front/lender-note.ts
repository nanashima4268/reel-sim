import * as T from 'three';
import { NOTE } from './lender-sound.ts';

/**
 * The note that goes into the lending unit, as paper: fibres, a watermark, raised ink, folds and the grime along them,
 * and a sheet that sags, keeps its folds and springs up as its last edge leaves the hand.
 * Only size, paper and wear are a real note's. The pattern is our own and says it is a specimen.
 */
export const SHEET = { w: 76, l: 150 } as const;
const PX = 7;
const [W, H] = [SHEET.w * PX, SHEET.l * PX];
type Pen = CanvasRenderingContext2D;

function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** where it has been folded, mm along and across, and how sharply */
const FOLDS = { across: [[75, 1], [37, 0.45], [113, 0.5]], along: [[38.6, 0.4]] } as const;

/** a closed curve of turning circles, as engine-turned patterns are drawn */
function rosette(g: Pen, x: number, y: number, r: number, petals: number, depth: number, turns: number, ink: string, width = 0.13) {
  g.strokeStyle = ink;
  g.lineWidth = width;
  g.beginPath();
  for (let i = 0; i <= 900; i++) {
    const a = (i / 900) * 2 * Math.PI;
    const q = r * (1 - depth + depth * Math.cos(petals * a)) * (1 + 0.06 * Math.cos(turns * a));
    g.lineTo(x + q * Math.cos(a), y + q * Math.sin(a));
  }
  g.stroke();
}

/** the printed ink: `raised` draws only what an engraved plate leaves standing on the paper */
function ink(g: Pen, raised: boolean) {
  const [deep, mid, soft, warm] = raised ? ['#fff', '#fff', '#fff', '#fff'] : ['#26404f', '#4d7284', '#7fa3a5', '#a88f6a'];
  if (!raised) {
    // the ground: fine waves that drift from one tint into the other
    for (let i = 0; i < 74; i++) {
      g.strokeStyle = i % 3 ? '#8fb0ad' : '#c3ab82';
      g.globalAlpha = 0.75;
      g.lineWidth = 0.2;
      g.beginPath();
      for (let y = 5; y <= 145; y += 1) g.lineTo(5 + i * 0.905 + 1.7 * Math.sin(y / 5.2 + i * 0.21) + 1.1 * Math.sin(y / 13 - i * 0.13), y);
      g.stroke();
    }
    for (let k = 0; k < 16; k++) rosette(g, 38, 118, 6 + k * 0.95, 12, 0.1 + 0.004 * k, 36, k % 2 ? soft : warm, 0.12);
    g.globalAlpha = 1;
  }
  for (let k = 0; k < 13; k++) rosette(g, 38, 32, 7 + k * 1.05, 9, 0.13, 27, k % 4 ? mid : deep, 0.13);
  for (let k = 0; k < 7; k++) rosette(g, 38, 32, 2 + k * 0.8, 6, 0.2, 18, deep, 0.13);
  // border of small arches
  g.strokeStyle = mid;
  g.lineWidth = 0.16;
  for (const [a, b, n, up] of [[4, 72, 34, false], [4, 146, 71, true]] as const) for (let i = 0; i < n; i++) for (const side of [0, 1]) for (const r of [0.95, 0.6, 0.3]) {
    const p = a + ((b - a) * (i + 0.5)) / n;
    const q = side ? (up ? 72 : 146) : 4;
    g.beginPath();
    g.arc(up ? q : p, up ? p : q, r, 0, 7);
    g.stroke();
  }
  g.strokeRect(5.4, 5.4, 65.2, 139.2);
  g.strokeRect(5.9, 5.9, 64.2, 138.2);
  const say = (t: string, x: number, y: number, size: number, turn = 0, color = deep, face = 'serif') => {
    g.save();
    g.translate(x, y);
    g.rotate(turn);
    g.font = `700 ${size}px ${face}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = color;
    g.fillText(t, 0, 0);
    g.restore();
  };
  // read with the short side at the left, as notes are held
  say('1000', 15.5, 75, 15, Math.PI / 2);
  say('千', 62, 20, 9, Math.PI / 2);
  say('1000', 63, 126, 7.5, Math.PI / 2);
  say('回胴模擬遊技台', 26.5, 111, 4.6, Math.PI / 2);
  // hatching under the numerals, thick to thin
  g.strokeStyle = deep;
  for (let i = 0; i < 30; i++) {
    g.lineWidth = 0.1 + 0.16 * Math.sin((i / 29) * Math.PI);
    g.beginPath();
    g.moveTo(8, 52 + i * 1.6);
    g.lineTo(9.6, 52 + i * 1.6);
    g.stroke();
  }
  if (raised) return;
  say('RS031500K', 65.6, 58, 3.6, Math.PI / 2, '#5a2f2a', 'monospace');
  say('RS031500K', 10.6, 122, 3.6, Math.PI / 2, '#5a2f2a', 'monospace');
  for (let i = 0; i < 9; i++) say('SPECIMEN 見本 ', 7.1, 14 + i * 15.6, 1.1, Math.PI / 2, mid, 'sans-serif');
}

/** height of the paper's surface at each pixel of a small map, mm: crumple, folds, and the ink that stands on it */
function relief(w: number, h: number) {
  const r = random(41);
  const z = new Float32Array(w * h);
  const at = SHEET.w / w;
  // creased facets: the distance between the two nearest of scattered points makes ridges
  for (const [n, deep] of [[70, 0.05], [420, 0.022]] as const) {
    const cell = Math.sqrt((SHEET.w * SHEET.l) / n);
    const [cw, ch] = [Math.ceil(SHEET.w / cell) + 2, Math.ceil(SHEET.l / cell) + 2];
    const pts = Array.from({ length: cw * ch }, () => [r(), r()]);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const [x, y] = [(i * at) / cell + 0.5, (j * at) / cell + 0.5];
      let [a, b] = [9, 9];
      for (let q = Math.floor(y) - 1; q <= Math.floor(y) + 1; q++) for (let p = Math.floor(x) - 1; p <= Math.floor(x) + 1; p++) {
        if (p < 0 || q < 0 || p >= cw || q >= ch) continue;
        const [u, v] = pts[q * cw + p];
        const d = (p + u - x) ** 2 + (q + v - y) ** 2;
        if (d < a) [a, b] = [d, a];
        else if (d < b) b = d;
      }
      z[j * w + i] += deep * Math.min(1, (Math.sqrt(b) - Math.sqrt(a)) * 1.6);
    }
  }
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    let v = 0.007 * (r() - 0.5); // felt of the fibres
    for (const [y, k] of FOLDS.across) v += 0.075 * k * Math.exp(-(((j * at - y) / 0.5) ** 2));
    for (const [x, k] of FOLDS.along) v += 0.075 * k * Math.exp(-(((i * at - x) / 0.5) ** 2));
    z[j * w + i] += v;
  }
  return z;
}

function maps() {
  const r = random(29);
  const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: w, height: h });
  const c = canvas(W, H);
  const g = c.getContext('2d')!;
  g.scale(PX, PX);
  g.fillStyle = '#ddd4b8';
  g.fillRect(0, 0, SHEET.w, SHEET.l);
  // clouds in the pulp
  for (let i = 0; i < 260; i++) {
    const [x, y, q] = [r() * SHEET.w, r() * SHEET.l, 2 + 7 * r()];
    const p = g.createRadialGradient(x, y, 0, x, y, q);
    const tone = r() < 0.5 ? '255,251,236' : '196,184,150';
    p.addColorStop(0, `rgba(${tone},0.10)`);
    p.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = p;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  // watermark: thin paper is lighter
  for (const [x, y, q, a] of [[38, 78, 15, 0.4], [33, 74, 6, 0.3], [43, 83, 7, 0.3], [38, 78, 4, -0.22]]) {
    const p = g.createRadialGradient(x, y, q * 0.35, x, y, q);
    const tone = a > 0 ? '255,253,243' : '176,166,136';
    p.addColorStop(0, `rgba(${tone},${Math.abs(a)})`);
    p.addColorStop(1, `rgba(${tone},0)`);
    g.fillStyle = p;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  ink(g, false);
  // handled for years: a grey film, thicker where thumbs hold it
  for (const [x, y, q, a] of [[12, 12, 26, 0.2], [66, 138, 28, 0.22], [40, 75, 70, 0.1], [70, 20, 18, 0.14], [8, 130, 20, 0.16]]) {
    const p = g.createRadialGradient(x, y, 0, x, y, q);
    p.addColorStop(0, `rgba(112,100,76,${a})`);
    p.addColorStop(1, 'rgba(112,100,76,0)');
    g.fillStyle = p;
    g.fillRect(x - q, y - q, 2 * q, 2 * q);
  }
  // long bast fibres lie in the sheet, over and under the ink
  for (let i = 0; i < 2600; i++) {
    const [x, y, a, l] = [r() * SHEET.w, r() * SHEET.l, r() * 7, 0.8 + 3.2 * r()];
    g.strokeStyle = r() < 0.55 ? '#fffdf0' : '#8d8060';
    g.globalAlpha = 0.05 + 0.1 * r();
    g.lineWidth = 0.05 + 0.07 * r();
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + l * Math.cos(a), y + l * Math.sin(a), x + l * Math.cos(a + 0.7) * 1.6, y + l * Math.sin(a + 0.7) * 1.6);
    g.stroke();
  }
  // folds: ink rubbed off the ridge, hands' grime beside it; and darker edges
  const fold = (x: number, y: number, w: number, l: number, k: number) => {
    const upright = l > w;
    const p = upright ? g.createLinearGradient(x - 3, 0, x + 3, 0) : g.createLinearGradient(0, y - 3, 0, y + 3);
    p.addColorStop(0, '#6b5f4400');
    p.addColorStop(0.44, '#6b5f44');
    p.addColorStop(0.56, '#6b5f44');
    p.addColorStop(1, '#6b5f4400');
    g.globalAlpha = 0.34 * k;
    g.fillStyle = p;
    upright ? g.fillRect(x - 3, 0, 6, l) : g.fillRect(0, y - 3, w, 6);
    g.fillStyle = '#f7f1dd';
    for (let s = 0; s < (upright ? l : w); s += 0.35) {
      g.globalAlpha = 0.75 * k * r();
      const o = 0.22 * (r() - 0.5);
      upright ? g.fillRect(x - 0.17 + o, s, 0.34, 0.4) : g.fillRect(s, y - 0.17 + o, 0.4, 0.34);
    }
  };
  for (const [y, k] of FOLDS.across) fold(0, y, SHEET.w, 0, k);
  for (const [x, k] of FOLDS.along) fold(x, 0, 0, SHEET.l, k);
  g.globalAlpha = 1;
  for (const [x0, y0, x1, y1] of [[0, 0, 2.4, 0], [76, 0, 73.6, 0], [0, 0, 0, 2.4], [0, 150, 0, 147.6]]) {
    const p = g.createLinearGradient(x0, y0, x1, y1);
    p.addColorStop(0, '#5d523a4a');
    p.addColorStop(1, '#5d523a00');
    g.fillStyle = p;
    g.fillRect(0, 0, SHEET.w, SHEET.l);
  }
  const map = new T.CanvasTexture(c);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;

  const [w, h] = [W / 2, H / 2];
  const z = relief(w, h);
  const plate = canvas(w, h);
  const pg = plate.getContext('2d', { willReadFrequently: true })!;
  pg.scale(PX / 2, PX / 2);
  ink(pg, true);
  const stands = pg.getImageData(0, 0, w, h).data;
  for (let i = 0; i < z.length; i++) z[i] += (0.03 * stands[4 * i + 3]) / 255;
  const n = new Uint8Array(4 * w * h);
  const step = (2 * SHEET.w) / w;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (z[j * w + Math.min(w - 1, i + 1)] - z[j * w + Math.max(0, i - 1)]) / step;
    const dy = (z[Math.min(h - 1, j + 1) * w + i] - z[Math.max(0, j - 1) * w + i]) / step;
    const l = 127 / Math.hypot(dx, dy, 1);
    n.set([128 - dx * l, 128 + dy * l, 128 + l, 255], 4 * ((h - 1 - j) * w + i));
  }
  const normal = new T.DataTexture(n, w, h);
  normal.magFilter = T.LinearFilter;
  normal.minFilter = T.LinearMipmapLinearFilter;
  normal.generateMipmaps = true;
  normal.anisotropy = 4;
  normal.needsUpdate = true;
  return { map, normal };
}

const ACROSS = 12;
const ALONG = 50;
/** mm a ms once the rollers have it: about 250 mm/s, by film */
const SPEED = 0.26;
/** how far its first edge is in when they take it */
const HELD = 16;

export interface PaperNote {
  group: T.Group;
  /** ms since it was offered; false when all of it is inside */
  pose(ms: number): boolean;
}

/** `upright`: the slot stands on end, so the sheet hangs in its own plane and does not sag. `lamp`: the light of the slot */
export function paperNote(lamp: string, upright: boolean): PaperNote {
  const { map, normal } = maps();
  const g = new T.PlaneGeometry(SHEET.w, SHEET.l, ACROSS, ALONG);
  // from its first edge outward, and lying flat
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  (p as T.BufferAttribute).setUsage(T.DynamicDrawUsage);
  const shine = new Float32Array(p.count * 3);
  g.setAttribute('color', new T.BufferAttribute(shine, 3).setUsage(T.DynamicDrawUsage));
  const paper = new T.Mesh(g, new T.MeshStandardMaterial({ color: '#c4c2b8', map, normalMap: normal, normalScale: new T.Vector2(1.7, 1.7), roughness: 0.92, side: T.DoubleSide, transparent: true }));
  // the slot's light comes through the paper: the same sheet once more, only as bright as what shines behind it
  const through = new T.Mesh(g, new T.MeshBasicMaterial({ map, vertexColors: true, side: T.DoubleSide, transparent: true, blending: T.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  paper.name = 'LENDER.note';
  const group = new T.Group();
  group.add(paper, through);
  const glow = new T.Color(lamp);
  const r = random(77);
  /** its own small unevenness */
  const uneven = Array.from({ length: p.count }, () => 0.5 * (r() - 0.5));
  const { smoothstep } = T.MathUtils;
  const bend = (s: number) => FOLDS.across.reduce((a, [y, k]) => a - 0.075 * k * Math.abs(s - y), 0) + 0.075 * 75;
  return {
    group,
    pose(ms) {
      const pull = Math.max(0, ms - NOTE.feed);
      const lead = pull ? -HELD - SPEED * Math.max(0, pull - 18) : 62 - (62 + HELD) * smoothstep(ms, 0, 250);
      if (lead <= -SHEET.l) return false;
      const out = SHEET.l + Math.min(0, lead);
      const free = smoothstep(pull, 60, 330); // the hand lets go
      for (let j = 0; j <= ALONG; j++) {
        const s = (j / ALONG) * SHEET.l;
        const z = lead + s;
        const u = Math.max(0, z);
        const k = smoothstep(z, 9, 30); // held flat in the mouth, between its lips
        // held by its far end it hangs a little between; let go, that end drops, then springs up as the last of it goes
        const sag = upright ? 0 : -3.4 * (1 - free) * Math.sin((Math.PI * Math.min(u, out)) / Math.max(20, out)) - 9 * free * (u / SHEET.l) ** 2 * 1.5;
        const spring = free * 15 * Math.exp(-(((out - 52) / 26) ** 2)) * (u / Math.max(30, out)) ** 1.6 + free * 1.6 * Math.sin(ms / 17 + s / 13) * (u / SHEET.l);
        for (let i = 0; i <= ACROSS; i++) {
          const at = j * (ACROSS + 1) + i;
          const x = (i / ACROSS - 0.5) * SHEET.w;
          const curl = 2.6 * (x / 38) ** 2 * (0.5 + 0.5 * free) + 0.9 * Math.sin(s / 21 + x / 17);
          p.setXYZ(at, x * (1 - 0.004 * k), k * (sag + spring + curl + bend(s) - bend(Math.max(0, -lead)) + uneven[at]), z);
          const lit = ms < NOTE.feed + 40 ? 0.5 * Math.exp(-Math.max(0, z - 8) / 15) * (z > -4 ? 1 : 0) : 0;
          shine[3 * at] = glow.r * lit;
          shine[3 * at + 1] = glow.g * lit;
          shine[3 * at + 2] = glow.b * lit;
        }
      }
      p.needsUpdate = true;
      g.attributes.color.needsUpdate = true;
      g.computeVertexNormals();
      g.computeBoundingSphere();
      (paper.material as T.MeshStandardMaterial).opacity = smoothstep(ms, 0, 140);
      through.visible = ms < NOTE.feed + 40;
      return true;
    },
  };
}
