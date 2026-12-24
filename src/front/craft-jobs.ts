import { toHalfFloat } from 'three/src/extras/DataUtils.js';

/**
 * Pictures that are worked out number by number while a machine loads. Each job knows only what it is given and gives the same
 * numbers on every run, so a worker can do them all (craft.ts). Nothing here may need the page or the whole of three.
 */

/**
 * A medal as struck: 25 mm of ferritic stainless steel, 1.6 mm at its rim (docs/research/medals.md).
 * Millimetres, lying flat, y through its middle. What the shape weighs and how it rings follow from here too.
 */
export const MEDAL = {
  radius: 12.5,
  /** half the thickness, at the rim and in the field */
  rim: 0.8,
  field: 0.61,
  /** the flat of the rim, and where the field begins */
  flat: [12.12, 10.9],
  basin: 10.62,
  /** of the relief: lower than the rim, which is what medals lie on */
  relief: 0.15,
} as const;


/** px of one face's square in the medal's maps, and of its radius */
export const SIZE = 512;
export const R = 246;
/** mm to a pixel */
const PIXEL = MEDAL.radius / R;
/** px of the corner outside the disc that holds the plain edge */
export const EDGE = 60;
/** what is drawn of one side of a medal, 0 to 1: the relief, its hairlines and its knocks; and where its random numbers stand */
export interface Face {
  mask: Float32Array;
  lines: Float32Array;
  knocks: Float32Array;
  seed: number;
}
/** how many random numbers one face takes in `medal` */
export const FACE_DRAWS = 3 * SIZE * SIZE + 2 * EDGE * EDGE;

/** box blur, three times over: about a Gaussian of `r` px. Not the canvas filter, which Safari does not have */
function soften(from: Float32Array, r: number) {
  let a = from;
  const k = 1 / (2 * r + 1);
  const sums = new Float32Array(SIZE);
  for (let pass = 0; pass < 3; pass++) {
    let b = new Float32Array(a.length);
    for (let row = 0; row < a.length; row += SIZE) {
      let sum = 0;
      for (let x = -r; x < SIZE; x++) {
        if (x + r < SIZE) sum += a[row + x + r];
        if (x > r) sum -= a[row + x - r - 1];
        if (x >= 0) b[row + x] = sum * k;
      }
    }
    a = b;
    // down all columns together, in the order they lie in memory
    b = new Float32Array(a.length);
    sums.fill(0);
    for (let y = -r; y < SIZE; y++) {
      const add = (y + r) * SIZE, off = (y - r - 1) * SIZE, to = y * SIZE;
      if (y + r < SIZE) for (let x = 0; x < SIZE; x++) sums[x] += a[add + x];
      if (y > r) for (let x = 0; x < SIZE; x++) sums[x] -= a[off + x];
      if (y >= 0) for (let x = 0; x < SIZE; x++) b[to + x] = sums[x] * k;
    }
    a = b;
  }
  return a;
}

function medal({ faces }: { faces: Face[] }) {
  const data = { normal: new Uint8ClampedArray(2 * SIZE * SIZE * 4), surface: new Uint8ClampedArray(2 * SIZE * SIZE * 4) };
  faces.forEach(({ mask, lines, knocks, seed }, side) => {
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
    const near = soften(mask, 1);
    const wide = soften(mask, 5);
    const foot = soften(mask, 3);
    const dents = soften(knocks, 1);
    const speckle = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < speckle.length; i++) speckle[i] = random() - 0.5;
    const wave = soften(speckle, 26);
    const height = new Float32Array(SIZE * SIZE);
    for (let i = 0; i < height.length; i++) {
      // domed, and worn flat at the top
      const stands = Math.min(0.92, 0.7 * near[i] + 0.38 * wide[i]);
      height[i] = MEDAL.relief * stands - 0.0016 * lines[i] - 0.018 * dents[i] + 0.35 * wave[i];
    }
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const i = y * SIZE + x;
        const o = 4 * (y * 2 * SIZE + side * SIZE + x);
        const r = Math.sqrt((x - SIZE / 2) ** 2 + (y - SIZE / 2) ** 2) * PIXEL;
        const edge = x < EDGE && y < EDGE;
        const rim = r > MEDAL.basin;
        const grain = random() - 0.5;
        const field = !rim && near[i] < 0.5;
        let dx = (height[x ? i - 1 : i] - height[x < SIZE - 1 ? i + 1 : i]) / (2 * PIXEL) + grain * (field ? 0.05 : 0.018);
        let dy = (height[y < SIZE - 1 ? i + SIZE : i] - height[y ? i - SIZE : i]) / (2 * PIXEL) + (random() - 0.5) * (field ? 0.05 : 0.018);
        if (edge) {
          dx = (random() - 0.5) * 0.05;
          dy = 0.05 * Math.sin(y * 1.9) + (random() - 0.5) * 0.05;
        }
        const k = 127 / Math.sqrt(dx * dx + dy * dy + 1);
        data.normal[o] = 128 + dx * k;
        data.normal[o + 1] = 128 + dy * k;
        data.normal[o + 2] = 128 + k;
        data.normal[o + 3] = 255;
        const slope = Math.abs(near[i] - 0.5) < 0.39 ? 1 : 0;
        const rough = edge ? 0.3 + 0.05 * Math.sin(y * 0.8) : rim ? 0.2 : field ? 0.33 : 0.21 + 0.1 * slope;
        // dirt and shade at the foot of what stands up, and along the wall of the rim
        const crevice = field ? Math.min(1, 1.7 * foot[i] + Math.max(0, 1 - (MEDAL.basin - r) / 0.45)) : 0;
        data.surface[o] = 255 * (1 - 0.62 * crevice);
        data.surface[o + 1] = 255 * (rough + 0.05 * lines[i] + 0.16 * crevice + 0.5 * wave[i] + 0.03 * grain);
        data.surface[o + 3] = 255;
      }
  });
  return data;
}

/** squared distance to the nearest zero of `g`, in place (Felzenszwalb and Huttenlocher) */
function squaredDistance(g: Float32Array, w: number, h: number) {
  const n = Math.max(w, h);
  const f = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  const line = (start: number, step: number, len: number) => {
    for (let q = 0; q < len; q++) f[q] = g[start + q * step];
    let k = 0;
    v[0] = 0;
    z[0] = -1e12;
    z[1] = 1e12;
    for (let q = 1; q < len; q++) {
      let x: number;
      do x = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
      while (x <= z[k] && --k > -1);
      k++;
      v[k] = q;
      z[k] = x;
      z[k + 1] = 1e12;
    }
    k = 0;
    for (let q = 0; q < len; q++) {
      while (z[k + 1] < q) k++;
      g[start + q * step] = f[v[k]] + (q - v[k]) ** 2;
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
}

/** each letter of a sheet, given as its pixels (RGBA, white on black), as a distance field (em units, negative inside) */
function letters({ ink, count, cell, em, cols, rows }: { ink: Uint8ClampedArray; count: number; cell: number; em: number; cols: number; rows: number }) {
  const [W, H] = [cols * cell, rows * cell];
  const out = new Uint16Array(W * H);
  const outside = new Float32Array(cell * cell);
  const inside = new Float32Array(cell * cell);
  for (let i = 0; i < count; i++) {
    const cx = (i % cols) * cell;
    const cy = Math.floor(i / cols) * cell;
    for (let j = 0; j < cell * cell; j++) {
      const a = ink[4 * ((cy + Math.floor(j / cell)) * W + cx + (j % cell))] / 255;
      outside[j] = a <= 0 ? 1e9 : Math.max(0, 0.5 - a) ** 2;
      inside[j] = a >= 1 ? 1e9 : Math.max(0, a - 0.5) ** 2;
    }
    squaredDistance(outside, cell, cell);
    squaredDistance(inside, cell, cell);
    let s = new Float32Array(cell * cell);
    for (let j = 0; j < s.length; j++) s[j] = (Math.sqrt(outside[j]) - Math.sqrt(inside[j])) / em;
    // two light blurs keep the bevels free of pixel steps
    for (let k = 0; k < 2; k++) {
      const b = new Float32Array(s.length);
      for (let y = 0; y < cell; y++)
        for (let x = 0; x < cell; x++) {
          const l = Math.max(0, x - 1);
          const r = Math.min(cell - 1, x + 1);
          const u = Math.max(0, y - 1) * cell;
          const m = y * cell;
          const n = Math.min(cell - 1, y + 1) * cell;
          b[m + x] = (s[m + x] * 4 + (s[m + l] + s[m + r] + s[u + x] + s[n + x]) * 2 + s[u + l] + s[u + r] + s[n + l] + s[n + r]) / 16;
        }
      s = b;
    }
    // stored bottom row first, the way the shader reads it
    for (let y = 0; y < cell; y++)
      for (let x = 0; x < cell; x++) out[(H - 1 - cy - y) * W + cx + x] = toHalfFloat(s[y * cell + x]);
  }
  return out;
}

/** a fixed scatter, the same on every run */
export const scatter = (i: number, k: number) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** px of the square of broken rock */
export const BREAKS = 256;
/** how rock breaks: pieces around scattered middles, 8 x 8 of them, seamless; the value is the distance to the next break (1 = half a piece) */
function breaks() {
  const [N, C] = [BREAKS, 8];
  const data = new Uint8Array(N * N);
  const mid = (cx: number, cy: number) => {
    const i = (((cy + C) % C) * C + ((cx + C) % C)) | 0;
    return [cx + 0.12 + 0.76 * scatter(i, 41), cy + 0.12 + 0.76 * scatter(i, 42)];
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const [px, py] = [(x / N) * C, (y / N) * C];
      const near: number[][] = [];
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) near.push(mid(Math.floor(px) + i, Math.floor(py) + j));
      let a = near[0];
      const d2 = (m: number[]) => (m[0] - px) ** 2 + (m[1] - py) ** 2;
      for (const m of near) if (d2(m) < d2(a)) a = m;
      let d = 1;
      // the break between two pieces lies halfway between their middles
      for (const m of near) if (m !== a) d = Math.min(d, (d2(m) - d2(a)) / (2 * Math.hypot(m[0] - a[0], m[1] - a[1])));
      data[y * N + x] = 255 * Math.min(1, d * 2);
    }
  return data;
}

export function random(seed: number) {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const SHEET = { w: 76, l: 150 } as const;
/** where it has been folded, mm along and across, and how sharply */
export const FOLDS = { across: [[75, 1], [37, 0.45], [113, 0.5]], along: [[38.6, 0.4]] } as const;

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

/** the slopes of a note's paper with the ink that stands on it (its opacity, 0 to 255) */
function paper({ stands, w, h }: { stands: Uint8ClampedArray; w: number; h: number }) {
  const z = relief(w, h);
  for (let i = 0; i < z.length; i++) z[i] += (0.03 * stands[4 * i + 3]) / 255;
  const n = new Uint8Array(4 * w * h);
  const step = (2 * SHEET.w) / w;
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const dx = (z[j * w + Math.min(w - 1, i + 1)] - z[j * w + Math.max(0, i - 1)]) / step;
    const dy = (z[Math.min(h - 1, j + 1) * w + i] - z[Math.max(0, j - 1) * w + i]) / step;
    const l = 127 / Math.hypot(dx, dy, 1);
    n.set([128 - dx * l, 128 + dy * l, 128 + l, 255], 4 * ((h - 1 - j) * w + i));
  }
  return n;
}

export const jobs = { medal, letters, breaks, paper };
