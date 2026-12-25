import * as T from 'three';
import { dice } from '../ice.ts';
import { at, Parts } from './parts.ts';

/**
 * The figures 1 to 8 (decision 0036): cut crystal in a double-edged steel frame, each number in its own colour, our own
 * letterforms. Behind each stand a ship's wheel, wings of ice and an instrument of the navigator's; a riveted plate carries it.
 */
type P = [number, number];
const FORMS: { edge: P[]; holes?: P[][] }[] = [
  { edge: [[12, 104], [42, 140], [70, 140], [70, 29], [92, 29], [92, 0], [12, 0], [12, 29], [36, 29], [36, 90], [26, 82]] },
  { edge: [[0, 118], [22, 140], [78, 140], [100, 118], [100, 80], [44, 30], [100, 30], [100, 0], [0, 0], [0, 34], [67, 93], [67, 106], [61, 111], [39, 111], [33, 106], [33, 94], [0, 94]] },
  { edge: [[0, 118], [22, 140], [78, 140], [100, 118], [100, 84], [87, 70], [100, 56], [100, 22], [78, 0], [22, 0], [0, 22], [0, 46], [33, 46], [33, 35], [39, 29], [61, 29], [67, 35], [67, 50], [61, 56], [38, 56], [38, 84], [61, 84], [67, 90], [67, 105], [61, 111], [39, 111], [33, 105], [33, 94], [0, 94]] },
  { edge: [[46, 140], [84, 140], [84, 60], [100, 60], [100, 31], [84, 31], [84, 0], [51, 0], [51, 31], [0, 31], [0, 60]], holes: [[[51, 96], [32, 60], [51, 60]]] },
  { edge: [[3, 140], [97, 140], [97, 109], [35, 109], [35, 91], [78, 91], [100, 69], [100, 22], [78, 0], [22, 0], [0, 22], [0, 44], [33, 44], [33, 35], [39, 29], [61, 29], [67, 35], [67, 56], [61, 62], [3, 62]] },
  { edge: [[78, 140], [22, 140], [0, 118], [0, 22], [22, 0], [78, 0], [100, 22], [100, 65], [78, 87], [33, 87], [33, 105], [39, 111], [61, 111], [67, 105], [67, 98], [100, 98], [100, 118]], holes: [[[33, 58], [61, 58], [67, 52], [67, 35], [61, 29], [39, 29], [33, 35]]] },
  { edge: [[0, 140], [100, 140], [100, 110], [56, 0], [19, 0], [61, 109], [0, 109]] },
  { edge: [[22, 140], [78, 140], [100, 118], [100, 84], [88, 70], [100, 56], [100, 22], [78, 0], [22, 0], [0, 22], [0, 56], [12, 70], [0, 84], [0, 118]], holes: [[[39, 111], [61, 111], [67, 105], [67, 90], [61, 84], [39, 84], [33, 90], [33, 105]], [[39, 56], [61, 56], [67, 50], [67, 35], [61, 29], [39, 29], [33, 35], [33, 50]]] },
];
/** deep colour, bright colour (linear light) */
export const HUES = ([['#5a10a8', '#d48cff'], ['#0a7a3c', '#6cffb0'], ['#0a2ed0', '#4f9bff'], ['#a80f58', '#ff7fb8'], ['#0592b4', '#5cf4ff'], ['#5468a0', '#e6f0ff'], ['#d04a00', '#ffc64a'], ['#0a6a9a', '#7fd0ff']] as const).map(([a, b]) => [new T.Color(a), new T.Color(b)] as const);

const SIZE = 0.01;
/** the outline moved `by` into the material, corners kept sharp */
function inset(line: P[], by: number, hole: boolean): P[] {
  let area = 0;
  line.forEach(([x, y], i) => { const [u, v] = line[(i + 1) % line.length]; area += x * v - u * y; });
  const side = (area > 0 ? 1 : -1) * (hole ? -1 : 1);
  return line.map((p, i) => {
    const a = line[(i + line.length - 1) % line.length], b = line[(i + 1) % line.length];
    const n = (u: P, v: P): P => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(-(v[1] - u[1]) / l) * side, ((v[0] - u[0]) / l) * side]; };
    const [m, k] = [n(a, p), n(p, b)];
    const s = by / Math.max(0.35, 1 + m[0] * k[0] + m[1] * k[1]);
    return [p[0] + (m[0] + k[0]) * s, p[1] + (m[1] + k[1]) * s];
  });
}
/** surfaces between the outline at successive depths: [into the material, towards the viewer] */
function moulding(form: (typeof FORMS)[number], profile: [number, number][]) {
  const pos: number[] = [];
  const lean = ([x, y]: P, z: number): [number, number, number] => [(x - 50 + (y - 70) * 0.07) * SIZE, (y - 70) * SIZE, z * SIZE];
  for (const [line, hole] of [[form.edge, false] as const, ...(form.holes ?? []).map((h) => [h, true] as const)]) {
    let area = 0;
    line.forEach(([x, y], i) => { const [u, v] = line[(i + 1) % line.length]; area += x * v - u * y; });
    const turn = (area > 0) !== hole;
    for (let r = 0; r + 1 < profile.length; r++) {
      const [a, b] = [inset(line, profile[r][0], hole), inset(line, profile[r + 1][0], hole)];
      for (let i = 0; i < line.length; i++) {
        const j = (i + 1) % line.length;
        const q = [lean(a[i], profile[r][1]), lean(a[j], profile[r][1]), lean(b[j], profile[r + 1][1]), lean(b[i], profile[r + 1][1])];
        for (const k of turn ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) pos.push(...q[k]);
      }
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}
function face(form: (typeof FORMS)[number], by: number, z: number) {
  const lean = ([x, y]: P) => new T.Vector2((x - 50 + (y - 70) * 0.07) * SIZE, (y - 70) * SIZE);
  const s = new T.Shape(inset(form.edge, by, false).map(lean));
  for (const h of form.holes ?? []) s.holes.push(new T.Path(inset(h, by, true).map(lean)));
  const g = new T.ShapeGeometry(s);
  g.translate(0, 0, z * SIZE);
  return g;
}

const CHROME = '#ffffff', BRASS = '#ffc060', IRON = '#7088ad', ICE = '#bfe4ff';
/** in an ornament `plate` says how far a part is ice, `snow` how far it takes the figure's colour */
const chrome = { shine: 0.9 }, brass = { shine: 0.75 }, iron = { shine: 0.45 };

/** tells the shader which part moves by itself: 7 the wheel (3 to 4: the wings) */
function marked(g: T.BufferGeometry, k: number) {
  const n = g.attributes.position.count;
  g.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(n * 2).fill(k), 2));
  return g;
}
/** the same again on the far side */
function doubled(g: T.BufferGeometry) {
  const p = [...g.attributes.position.array];
  for (let i = 0, n = p.length; i < n; i += 9) for (const k of [0, 6, 3]) p.push(p[i + k], p[i + k + 1], -p[i + k + 2]);
  const d = new T.BufferGeometry();
  d.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  d.computeVertexNormals();
  return d;
}
const DEEP = 9;
export function digit(n: number) {
  const f = FORMS[n - 1];
  const front = (profile: [number, number][]) => doubled(moulding(f, profile.map(([a, b]) => [a, b + DEEP])));
  const frame = new Parts()
    // a dark edge all round keeps the number clear of what stands behind it
    .add(front([[-3.0, -5.2], [-3.0, -2.6], [-0.4, -2.0]]), '#071227', { shine: 0.35 })
    // its side: a groove with a band of the figure's colour between two steel lips
    .add(front([[-3.0, -7.0], [-3.9, -6.4], [-3.9, -5.4], [-3.0, -5.2]]), CHROME, chrome)
    .add(front([[-1.8, -9.0], [-1.8, -7.4], [-3.0, -7.0]]), '#ffffff', { shine: 0.8, glow: 0.35, snow: 1 })
    .add(front([[-0.4, -2.0], [0, -1.2], [0.5, 0.6], [1.5, 2.0], [3.6, 4.4], [4.3, 4.6], [5.0, 4.4], [7.2, 1.8], [7.6, 0.8], [7.9, -2]]), CHROME, chrome)
    .build();
  const [rim, top] = [moulding(f, [[7.8, -2 + DEEP], [8.6, 0.6 + DEEP], [10.4, 2.2 + DEEP]]), face(f, 10.4, 2.2 + DEEP).toNonIndexed()];
  const stone = new T.BufferGeometry();
  stone.setAttribute('position', new T.Float32BufferAttribute([...rim.attributes.position.array, ...top.attributes.position.array], 3));
  return { frame, stone: doubled(stone) };
}

const lathe = (points: [number, number][], n = 28) => new T.LatheGeometry(points.map(([r, y]) => new T.Vector2(r, y)), n);
const plate = (points: P[], depth: number, cut = 0.012, holes: P[][] = []) => {
  const s = new T.Shape(points.map(([x, y]) => new T.Vector2(x, y)));
  for (const h of holes) s.holes.push(new T.Path(h.map(([x, y]) => new T.Vector2(x, y))));
  const g = new T.ExtrudeGeometry(s, { depth, bevelThickness: cut, bevelSize: cut, bevelOffset: -cut * 0.5, bevelSegments: 2 });
  g.translate(0, 0, -depth / 2);
  return g;
};
const round = (r: number, n: number, turn = 0): P[] => Array.from({ length: n }, (_, i) => [Math.cos(turn + (i / n) * 6.28318) * r, Math.sin(turn + (i / n) * 6.28318) * r]);

/** eight instruments, each about 1 high, facing the viewer */
const EMBLEMS: ((p: Parts, m: T.Matrix4) => void)[] = [
  // an anchor
  (p, m) => {
    const put = (g: T.BufferGeometry, c: string, k: object, t = new T.Matrix4()) => p.add(g, c, k, m.clone().multiply(t));
    put(new T.TorusGeometry(0.13, 0.035, 8, 24), BRASS, brass, at(0, 0.44, 0));
    put(new T.CylinderGeometry(0.045, 0.06, 0.86, 8), CHROME, chrome, at(0, -0.08, 0));
    put(new T.CylinderGeometry(0.035, 0.035, 0.56, 8), BRASS, brass, at(0, 0.24, 0, 0, 0, Math.PI / 2));
    for (const s of [-1, 1]) put(new T.SphereGeometry(0.055, 10, 8), BRASS, brass, at(s * 0.29, 0.24, 0));
    put(new T.TorusGeometry(0.40, 0.055, 8, 24, Math.PI * 0.86), CHROME, chrome, at(0, -0.10, 0, 0, 0, Math.PI * 1.07));
    for (const s of [-1, 1]) put(plate([[-0.12, 0], [0, 0.24], [0.12, 0], [0, -0.05]], 0.05), CHROME, chrome, at(s * 0.40, -0.13, 0, 0, 0, s * -0.25));
  },
  // the ship's bell
  (p, m) => {
    p.add(lathe([[0.0, 0.42], [0.10, 0.42], [0.20, 0.36], [0.24, 0.20], [0.26, -0.05], [0.33, -0.24], [0.43, -0.32], [0.43, -0.37], [0.36, -0.38], [0.30, -0.30]], 36), BRASS, { shine: 0.85 }, m);
    for (const y of [0.17, -0.16]) p.add(new T.TorusGeometry(y > 0 ? 0.247 : 0.293, 0.016, 6, 36), BRASS, brass, m.clone().multiply(at(0, y, 0, Math.PI / 2)));
    p.add(new T.TorusGeometry(0.11, 0.03, 8, 20), CHROME, chrome, m.clone().multiply(at(0, 0.52, 0)));
    p.add(new T.SphereGeometry(0.09, 12, 10), IRON, iron, m.clone().multiply(at(0, -0.42, 0)));
    p.add(new T.CylinderGeometry(0.03, 0.03, 0.22, 6), '#e8d0a0', {}, m.clone().multiply(at(0, -0.56, 0)));
  },
  // a compass
  (p, m) => {
    p.add(lathe([[0.36, -0.06], [0.50, -0.06], [0.52, 0.0], [0.49, 0.09], [0.42, 0.10], [0.40, 0.04]], 48), BRASS, { shine: 0.85 }, m.clone().multiply(at(0, 0, 0, Math.PI / 2)));
    p.add(new T.CircleGeometry(0.41, 40), '#0c2348', { shine: 0.3 }, m.clone().multiply(at(0, 0, 0.0)));
    for (let i = 0; i < 16; i++) {
      const long = i % 4 === 0 ? 0.37 : i % 2 === 0 ? 0.27 : 0.17, w = i % 4 === 0 ? 0.075 : 0.05;
      p.add(plate([[0, long], [w, w], [0, 0], [-w, w]], 0.02, 0.008), i === 0 ? '#ff7a2a' : i % 2 ? CHROME : '#f4ead2', i === 0 ? { shine: 0.4, glow: 0.4 } : chrome, m.clone().multiply(at(0, 0, 0.03 + (i % 4 ? 0 : 0.02), 0, 0, (i / 16) * -6.28318)));
    }
    p.add(new T.SphereGeometry(0.05, 12, 10), BRASS, brass, m.clone().multiply(at(0, 0, 0.06)));
    p.add(new T.TorusGeometry(0.10, 0.025, 8, 20), BRASS, brass, m.clone().multiply(at(0, 0.59, 0)));
  },
  // a storm lantern
  (p, m) => {
    const put = (g: T.BufferGeometry, c: string, k: object, t = new T.Matrix4()) => p.add(g, c, k, m.clone().multiply(t));
    put(lathe([[0, -0.50], [0.26, -0.50], [0.28, -0.44], [0.24, -0.36], [0.17, -0.32], [0, -0.31]]), BRASS, brass);
    put(lathe([[0.17, -0.30], [0.25, -0.12], [0.25, 0.10], [0.16, 0.25]]), '#ff8a24', { glow: 0.9 });
    put(lathe([[0.18, 0.24], [0.25, 0.28], [0.21, 0.36], [0.12, 0.42], [0.12, 0.48], [0.0, 0.50]]), BRASS, brass);
    for (let i = 0; i < 6; i++) put(new T.TorusGeometry(0.30, 0.014, 5, 12, Math.PI), CHROME, chrome, at(0, -0.02, 0, 0, i * 1.0472, -Math.PI / 2));
    for (const y of [-0.1, 0.08]) put(new T.TorusGeometry(0.285, 0.014, 5, 28), CHROME, chrome, at(0, y, 0, Math.PI / 2));
    put(new T.TorusGeometry(0.27, 0.02, 6, 24, Math.PI), CHROME, chrome, at(0, 0.36, 0));
  },
  // a telescope
  (p, m) => {
    const t = m.clone().multiply(at(0, 0.02, 0, 0.35, 0.3, -0.85));
    p.add(lathe([[0, 0.66], [0.15, 0.66], [0.18, 0.62], [0.18, 0.52], [0.155, 0.50], [0.155, 0.16], [0.175, 0.14], [0.175, 0.06], [0.125, 0.05], [0.125, -0.26], [0.145, -0.28], [0.145, -0.34], [0.10, -0.35], [0.10, -0.62], [0.13, -0.64], [0.13, -0.72], [0, -0.73]], 30), BRASS, { shine: 0.85 }, t);
    p.add(lathe([[0.158, 0.48], [0.158, 0.18]], 30), '#1a2c56', { shine: 0.5 }, t);
    p.add(new T.CircleGeometry(0.145, 24), '#5fd0ff', { glow: 0.5, shine: 0.9 }, t.clone().multiply(at(0, 0.665, 0, -Math.PI / 2)));
  },
  // a sextant
  (p, m) => {
    const arc: P[] = [], back: P[] = [];
    for (let i = 0; i <= 18; i++) { const a = -Math.PI / 2 - 0.62 + (i / 18) * 1.24; arc.push([Math.cos(a) * 0.92, 0.46 + Math.sin(a) * 0.92]); back.unshift([Math.cos(a) * 0.79, 0.46 + Math.sin(a) * 0.79]); }
    p.add(plate([...arc, ...back], 0.05), BRASS, { shine: 0.85 }, m);
    for (const s of [-1, 1]) p.add(plate([[0, 0.50], [s * 0.05, 0.50], [s * 0.52, -0.24], [s * 0.45, -0.24]], 0.04), BRASS, brass, m);
    p.add(plate([[-0.30, 0.02], [0.30, 0.02], [0.30, 0.07], [-0.30, 0.07]], 0.04), BRASS, brass, m);
    p.add(plate([[-0.03, 0.55], [0.03, 0.55], [0.21, -0.48], [0.12, -0.49]], 0.03), CHROME, chrome, m.clone().multiply(at(0, 0, 0.05)));
    p.add(lathe([[0, -0.2], [0.075, -0.2], [0.06, -0.02], [0.09, 0.0], [0.09, 0.16], [0, 0.17]], 18), CHROME, chrome, m.clone().multiply(at(-0.22, 0.13, 0.10, 0, 0, Math.PI / 2)));
    p.add(new T.BoxGeometry(0.16, 0.12, 0.05), '#5fd0ff', { glow: 0.35, shine: 0.9 }, m.clone().multiply(at(0.16, 0.18, 0.09)));
    p.add(new T.SphereGeometry(0.07, 12, 10), CHROME, chrome, m.clone().multiply(at(0, 0.48, 0.05)));
  },
  // the pole star
  (p, m) => {
    for (let i = 0; i < 8; i++) {
      const long = i % 2 ? 0.42 : 0.70, w = i % 2 ? 0.09 : 0.14, t = m.clone().multiply(at(0, 0, i % 2 ? -0.02 : 0.02, 0, 0, (i / 8) * 6.28318));
      const g = new T.BufferGeometry();
      const [a, b, c, d]: [number, number, number][] = [[0, long, 0], [-w, w, 0], [w, w, 0], [0, 0, 0.13]];
      g.setAttribute('position', new T.Float32BufferAttribute([...a, ...b, ...d, ...a, ...d, ...c], 3));
      g.computeVertexNormals();
      p.add(g, '#ffd070', { shine: 0.95, glow: 0.12 }, t);
    }
    p.add(new T.TorusGeometry(0.34, 0.028, 8, 48), CHROME, chrome, m);
    p.add(new T.TorusGeometry(0.42, 0.014, 6, 48), BRASS, brass, m);
    p.add(new T.OctahedronGeometry(0.11), '#fff0c0', { glow: 0.6, shine: 0.9 }, m.clone().multiply(at(0, 0, 0.12)));
  },
  // the chronometer
  (p, m) => {
    p.add(lathe([[0.37, -0.10], [0.47, -0.10], [0.50, 0.0], [0.46, 0.10], [0.40, 0.11], [0.37, 0.05]], 48), CHROME, { shine: 0.9 }, m.clone().multiply(at(0, 0, 0, Math.PI / 2)));
    p.add(new T.CircleGeometry(0.39, 40), '#f3ecd8', { shine: 0.1 }, m.clone().multiply(at(0, 0, 0.02)));
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.28318; p.add(new T.BoxGeometry(i % 3 ? 0.014 : 0.03, 0.075, 0.01), '#13244a', {}, m.clone().multiply(at(Math.sin(a) * 0.32, Math.cos(a) * 0.32, 0.03, 0, 0, -a))); }
    for (const [a, l, w] of [[-0.9, 0.20, 0.032], [0.95, 0.29, 0.022]]) p.add(plate([[-w / 2, -0.05], [w / 2, -0.05], [w, l * 0.65], [0, l], [-w, l * 0.65]], 0.012, 0.004), '#13244a', { shine: 0.5 }, m.clone().multiply(at(0, 0, 0.05, 0, 0, -a)));
    p.add(new T.CylinderGeometry(0.05, 0.05, 0.13, 12), BRASS, brass, m.clone().multiply(at(0, 0.55, 0)));
    p.add(new T.TorusGeometry(0.12, 0.026, 8, 24), BRASS, brass, m.clone().multiply(at(0, 0.67, 0)));
  },
];

/** the wheel, the wings, the instrument and the plate behind and below figure `n` */
export function ornament(n: number) {
  const p = new Parts();
  const rnd = dice(500 + n);
  // --- the ship's wheel
  const wheel = at(0, 0.06, -0.24);
  const put = (g: T.BufferGeometry, c: string, k: object, t = new T.Matrix4()) => p.add(marked(g, 7), c, k, wheel.clone().multiply(t));
  put(new T.TorusGeometry(0.62, 0.055, 6, 56), BRASS, brass, at(0, 0, 0, 0, 0, 0, [1, 1, 0.8]));
  put(new T.TorusGeometry(0.62, 0.020, 6, 56), CHROME, chrome, at(0, 0, 0.05));
  put(new T.TorusGeometry(0.46, 0.022, 6, 48), CHROME, chrome);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * 6.28318, t = at(0, 0, 0, 0, 0, a);
    put(lathe([[0.022, 0.1], [0.030, 0.42], [0.022, 0.56], [0.05, 0.60], [0.05, 0.66], [0.028, 0.69], [0.044, 0.76], [0.046, 0.84], [0.026, 0.92], [0.0, 0.94]], 9), BRASS, brass, t);
    put(new T.SphereGeometry(0.03, 8, 6), CHROME, chrome, at(Math.cos(a + 0.39) * 0.62, Math.sin(a + 0.39) * 0.62, 0.05));
  }
  // --- wings: long crystals, the lower ones shorter, each with a ridge
  for (const side of [-1, 1]) for (let row = 0; row < 2; row++) for (let i = 0; i < 7 - row; i++) {
    const k = i / 6, a = 0.16 + k * 1.42 + row * 0.12 + (rnd() - 0.5) * 0.07;
    const long = (0.62 + 0.52 * Math.sin(0.55 + k * 2.1)) * (row ? 0.66 : 1) * (0.93 + rnd() * 0.14), w = (0.075 + 0.025 * Math.sin(k * 3)) * (row ? 0.8 : 1);
    const g = new T.BufferGeometry();
    const tip: [number, number, number] = [0, long, 0.0], l: [number, number, number] = [-w, long * 0.66, 0], r: [number, number, number] = [w * 0.8, long * 0.74, 0], f: [number, number, number] = [0.01, long * 0.62, w * 0.8], base: [number, number, number] = [0, 0, 0.03];
    g.setAttribute('position', new T.Float32BufferAttribute([...tip, ...l, ...f, ...tip, ...f, ...r, ...l, ...base, ...f, ...f, ...base, ...r], 3));
    // how far from the crystal's outer edge, and how far along it
    const [T1, L, F, B, R] = [[3, 1], [3, 0.66], [3.9, 0.62], [3, 0], [3, 0.74]];
    g.setAttribute('uv', new T.Float32BufferAttribute([T1, L, F, T1, F, R, L, B, F, F, B, R].flat(), 2));
    g.computeVertexNormals();
    const t = new T.Matrix4().makeScale(side, 1, 1).multiply(at(0.30, -0.30, -0.16 + row * 0.05 - i * 0.004, 0, 0, a - Math.PI / 2 + 0.05));
    p.add(side < 0 ? flipped(g) : g, ICE, { shine: 0.9, plate: 1, snow: 0.3 + 0.5 * k }, t);
  }
  // --- the instrument above
  EMBLEMS[n - 1](p, at(0, 0.80, -0.10, 0, 0, n % 2 ? 0.10 : -0.10, 0.62));
  // --- the plate that carries it, before the number's foot
  const w = 0.62;
  p.add(plate([[-w, -0.02], [-w + 0.08, 0.055], [-0.20, 0.055], [-0.14, 0.095], [0.14, 0.095], [0.20, 0.055], [w - 0.08, 0.055], [w, -0.02], [w - 0.10, -0.085], [0.22, -0.085], [0, -0.17], [-0.22, -0.085], [-w + 0.10, -0.085]], 0.07, 0.022), CHROME, chrome, at(0, -0.79, 0.03));
  p.add(plate([[-w + 0.10, -0.015], [-w + 0.14, 0.022], [w - 0.14, 0.022], [w - 0.10, -0.015], [w - 0.16, -0.052], [-w + 0.16, -0.052]], 0.075, 0.008), '#12264e', { shine: 0.5 }, at(0, -0.79, 0.045));
  for (const s of [-1, 1]) {
    p.add(new T.SphereGeometry(0.026, 10, 8), BRASS, brass, at(s * (w - 0.065), -0.805, 0.09));
    for (let i = 0; i < 3; i++) p.add(new T.OctahedronGeometry(0.030), '#ffffff', { shine: 0.9, glow: 0.35, snow: 1 }, at(s * (0.40 - i * 0.085), -0.805, 0.095, 0, 0, 0, [1.2, 0.8, 0.7]));
  }
  p.add(new T.OctahedronGeometry(0.075), '#ffffff', { shine: 1, glow: 0.3, snow: 1 }, at(0, -0.795, 0.09, 0, 0, 0, [1, 1.15, 0.7]));
  return p.build();
}
function flipped(g: T.BufferGeometry) {
  const { position: p, uv } = g.attributes;
  // the matrix mirrors it: turn the faces back
  for (let i = 0; i < p.count; i += 3) for (const k of [0, 1, 2]) {
    const x = p.array[(i + 1) * 3 + k];
    p.array[(i + 1) * 3 + k] = p.array[(i + 2) * 3 + k];
    p.array[(i + 2) * 3 + k] = x;
    if (k > 1) continue;
    const u = uv.array[(i + 1) * 2 + k];
    uv.array[(i + 1) * 2 + k] = uv.array[(i + 2) * 2 + k];
    uv.array[(i + 2) * 2 + k] = u;
  }
  g.computeVertexNormals();
  return g;
}
