import * as T from 'three';
import { cards } from './cards.ts';
import { Parts } from './parts.ts';
import { PARTS } from './sheet.ts';

/**
 * The figures 1 to 8 (decision 0036): cut crystal in a double-edged steel frame, each number in its own colour, our own
 * letterforms. Behind each stand a ship's wheel and two crests of ice; one of the navigator's instruments hangs at its foot.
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

const CHROME = '#ffffff';
const chrome = { shine: 0.9 };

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
    .add(front([[-3.4, -6.0], [-3.4, -3.0], [-2.6, -1.9], [-0.9, -1.4]]), '#050c1c', { shine: 0.35 })
    // its side: a groove with a band of the figure's colour between two steel lips
    .add(front([[-2.2, -9.0], [-2.2, -7.6], [-3.4, -7.0], [-3.9, -6.4], [-3.4, -6.0]]), CHROME, chrome)
    // the frame: rounded outside, one broad chamfer, a bright lip, a steep fall to the stone
    .add(front([[-0.9, -1.4], [-0.6, 0.2], [0.0, 1.2], [0.9, 1.8]]), CHROME, { shine: 1 })
    .add(front([[0.9, 1.8], [6.1, 4.9]]), CHROME, { shine: 0.8, plate: 1 })
    .add(front([[6.1, 4.9], [6.7, 5.1], [7.2, 4.8], [7.4, 4.2]]), CHROME, { shine: 1 })
    .add(front([[7.4, 4.2], [8.3, -2]]), '#5c6f94', { shine: 0.9 })
    .build();
  const [rim, top] = [moulding(f, [[8.0, -2 + DEEP], [8.6, 0.2 + DEEP], [11.0, 2.0 + DEEP]]), face(f, 11.0, 2.0 + DEEP).toNonIndexed()];
  const stone = new T.BufferGeometry();
  stone.setAttribute('position', new T.Float32BufferAttribute([...rim.attributes.position.array, ...top.attributes.position.array], 3));
  return { frame, stone: doubled(stone) };
}


/** the wheel and the crests behind figure `n`; no two figures have them quite alike */
export function behind(n: number) {
  const [a, b] = n % 2 ? [PARTS.crestA, PARTS.crestB] : [PARTS.crestB, PARTS.crestA], lean = ((n * 5) % 8) / 8 - 0.5;
  return cards([
    { cell: PARTS.wheel, at: [0, 0.02, -0.3], high: 1.80, move: 'spin', dim: 0.30 },
    { cell: b, at: [0.46, 0.44, -0.2], high: 0.94, turn: -0.74 + lean * 0.2, move: 'grow', tint: 1 },
    { cell: a, at: [-0.46, 0.38, -0.2], high: 0.96, turn: 0.80 + lean * 0.2, mirror: true, move: 'grow', tint: 1 },
    { cell: b, at: [-0.52, -0.30, -0.2], high: 0.84, turn: 1.62 + lean * 0.25, move: 'grow', tint: 1 },
    { cell: a, at: [0.52, -0.30, -0.2], high: 0.84, turn: -1.58 + lean * 0.25, mirror: true, move: 'grow', tint: 1 },
  ]);
}
/** the instrument before it, at its outer foot */
export const before = (n: number, side: number) => cards([{ cell: PARTS.tools[n - 1], at: [side * 0.50, -0.48, 0.2], high: PARTS.tools[n - 1].box[3] / 460 }]);
