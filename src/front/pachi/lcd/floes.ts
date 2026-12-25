import * as T from 'three';
import { dice } from './dice.ts';

type V3 = [number, number, number];
const tri = (at: number[], a: V3, b: V3, c: V3) => at.push(...a, ...b, ...c);
function solid(at: number[]) {
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(at, 3));
  g.computeVertexNormals();
  return g;
}
/** an outline as ice breaks: long straight sides, a few short ones */
function outline(rnd: () => number, n: number, deep: number): [number, number][] {
  const turn = rnd() * 7;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = turn + ((i + (rnd() - 0.5) * 0.75) / n) * Math.PI * 2;
    const r = 0.74 + rnd() * 0.36;
    const p: [number, number] = [Math.cos(a) * r, Math.sin(a) * r * deep];
    const q = out.at(-1);
    // a side that has crumbled a little
    if (q && rnd() < 0.6) out.push([(p[0] + q[0]) / 2 + (rnd() - 0.5) * 0.09, (p[1] + q[1]) / 2 + (rnd() - 0.5) * 0.09]);
    out.push(p);
  }
  return out;
}

/** a floe 1 wide and about 1 high above the water: a slab with a broken wall, a ledge at the water, ridges of piled ice on top */
export function floe(rnd: () => number) {
  const at: number[] = [];
  const rim = outline(rnd, 8 + Math.floor(rnd() * 4), 0.72);
  const n = rim.length;
  const lift = rim.map(() => 0.72 + rnd() * 0.36);
  const ring = (k: number, h: (i: number) => number, j = 0): V3[] => rim.map(([x, z], i) => [x * (k + (rnd() - 0.5) * j), h(i), z * (k + (rnd() - 0.5) * j)]);
  const low = ring(0.92, () => -0.9), water = ring(1.07, () => 0.0, 0.05), ledge = ring(1.05, () => 0.12, 0.04), wall = ring(0.99, (i) => lift[i] * 0.55, 0.03);
  const edge = ring(0.985, (i) => lift[i]), bevel = ring(0.95, (i) => lift[i] + 0.06), inner = ring(0.55, () => 0.98 + rnd() * 0.16, 0.2);
  const mid: V3 = [(rnd() - 0.5) * 0.3, 1.02 + rnd() * 0.18, (rnd() - 0.5) * 0.2];
  const band = (a: V3[], b: V3[]) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      tri(at, a[i], b[i], a[j]);
      tri(at, a[j], b[i], b[j]);
    }
  };
  band(low, water), band(water, ledge), band(ledge, wall), band(wall, edge), band(edge, bevel), band(bevel, inner);
  for (let i = 0; i < n; i++) tri(at, inner[i], mid, inner[(i + 1) % n]);
  // blocks pushed up on it
  const blocks = Math.floor(rnd() * 4);
  for (let k = 0; k < blocks; k++) {
    const a = rnd() * 7, r = 0.2 + rnd() * 0.5;
    block(at, rnd, [Math.cos(a) * r, 0.9, Math.sin(a) * r * 0.65], 0.10 + rnd() * 0.12, 0.35 + rnd() * 0.9, 0.5);
  }
  return { ice: solid(at), rim };
}

/** a slanting block with a sloped top */
function block(at: number[], rnd: () => number, [x, y, z]: V3, r: number, h: number, lean: number) {
  const n = 5 + Math.floor(rnd() * 3), t = rnd() * 7;
  const slope = [(rnd() - 0.5) * 1.1, (rnd() - 0.5) * 1.1], push = [(rnd() - 0.5) * lean * r * 2, (rnd() - 0.5) * lean * r * 2];
  const a: V3[] = [], b: V3[] = [], m: V3[] = [];
  for (let i = 0; i < n; i++) {
    const w = t + ((i + (rnd() - 0.5) * 0.6) / n) * Math.PI * 2, k = r * (0.8 + rnd() * 0.45);
    const [u, v] = [Math.cos(w) * k, Math.sin(w) * k];
    a.push([x + u * 1.12, y - 0.25, z + v * 1.12]);
    b.push([x + u * 0.86 + push[0], y + h * (1 + (slope[0] * u + slope[1] * v) / (r * 2.6)), z + v * 0.86 + push[1]]);
    m.push([x + u * 0.80 + push[0], y + h * (1.03 + (slope[0] * u + slope[1] * v) / (r * 2.6)), z + v * 0.80 + push[1]]);
  }
  const c: V3 = [x + push[0], y + h * 1.05, z + push[1]];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    tri(at, a[i], b[i], a[j]), tri(at, a[j], b[i], b[j]);
    tri(at, b[i], m[i], b[j]), tri(at, b[j], m[i], m[j]);
    tri(at, m[i], c, m[j]);
  }
}

/** an iceberg, about 1 wide and 1 high: towers that lean on one another, terraces, a slope down to the water */
export function berg(rnd: () => number) {
  const at: number[] = [];
  const towers = 9 + Math.floor(rnd() * 5);
  const lean = (rnd() - 0.5) * 0.8;
  for (let i = 0; i < towers; i++) {
    const u = i / (towers - 1) - 0.5;
    const tall = Math.max(0.12, (1 - Math.abs(u - lean * 0.35) * 1.75) * (0.62 + rnd() * 0.5));
    block(at, rnd, [u * 1.5 + (rnd() - 0.5) * 0.12, 0, (rnd() - 0.5) * 0.34], 0.13 + rnd() * 0.13, tall, 0.28);
  }
  for (let i = 0; i < 7; i++) block(at, rnd, [(rnd() - 0.5) * 1.9, 0, 0.12 + rnd() * 0.42], 0.08 + rnd() * 0.12, 0.06 + rnd() * 0.18, 0.5);
  return solid(at);
}

/** what shows round a floe under water, and the foam at its edge: a flat ring, `t` 0 at the ice to 1 outside */
export function skirt(rim: [number, number][]) {
  const p: number[] = [], t: number[] = [], idx: number[] = [];
  const n = rim.length;
  rim.forEach(([x, z], i) => {
    p.push(x * 0.95, 0, z * 0.95, x * 1.34, 0, z * 1.40);
    t.push(0, 1);
    const a = i * 2, b = ((i + 1) % n) * 2;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  });
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3));
  g.setAttribute('out1', new T.Float32BufferAttribute(t, 1));
  g.setIndex(idx);
  return g;
}

/** a flat, sharp piece, broken out of a plate */
export function splinter() {
  const at: number[] = [], rnd = dice(5), n = 5;
  const rim = Array.from({ length: n }, (_, i): V3 => { const a = ((i + (rnd() - 0.5) * 0.7) / n) * Math.PI * 2, r = 0.22 + rnd() * 0.30; return [Math.cos(a) * r, 0, Math.sin(a) * r * 0.62]; });
  for (let i = 0; i < n; i++) {
    const [p, q] = [rim[i], rim[(i + 1) % n]], up = (v: V3): V3 => [v[0] * 0.8, 0.09, v[2] * 0.8], low = (v: V3): V3 => [v[0] * 0.86, -0.07, v[2] * 0.86];
    tri(at, up(p), [0.03, 0.11, 0], up(q)), tri(at, low(q), [0, -0.09, 0], low(p));
    tri(at, p, up(p), q), tri(at, q, up(p), up(q)), tri(at, low(p), p, low(q)), tri(at, low(q), p, q);
  }
  return solid(at);
}
