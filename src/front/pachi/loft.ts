import * as T from 'three';
import { toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { V2 } from './ice.ts';

export type V3 = [number, number, number];

/** a surface through a grid of points; folds sharper than 40 degrees stay sharp */
export function loft(nu: number, nv: number, at: (u: number, v: number) => V3) {
  const g = new T.PlaneGeometry(1, 1, nu, nv);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) position.setXYZ(i, ...at(uv.getX(i), uv.getY(i)));
  return toCreasedNormals(g, 0.7);
}
/** lines of points joined to a surface, [across][along] */
export const skinOver = (lines: V3[][]) => loft(lines.length - 1, lines[0].length - 1, (u, v) => lines[Math.round(u * (lines.length - 1))][Math.round(v * (lines[0].length - 1))]);

/** corners of an open line made round */
export function soften(path: V2[], r: number, n = 6): V2[] {
  return path.flatMap((p, i): V2[] => {
    if (i === 0 || i === path.length - 1) return [p];
    const reach = (q: V2): V2 => {
      const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
      const k = Math.min(r, d * 0.45) / d;
      return [p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k];
    };
    const a = reach(path[i - 1]), b = reach(path[i + 1]);
    return Array.from({ length: n + 1 }, (_, k) => {
      const t = k / n;
      return [0, 1].map((c) => (1 - t) ** 2 * a[c] + 2 * t * (1 - t) * p[c] + t * t * b[c]) as V2;
    });
  });
}

/** a line moved to its left by d */
export const beside = (path: V2[], d: number): V2[] => path.map((p, i) => {
  const dir = (a: V2, b: V2): V2 => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l];
  };
  const m = i > 0 ? dir(path[i - 1], p) : dir(p, path[i + 1]);
  const n = i < path.length - 1 ? dir(p, path[i + 1]) : m;
  const k = d / (1 + m[0] * n[0] + m[1] * n[1]);
  return [p[0] + (m[0] + n[0]) * k, p[1] + (m[1] + n[1]) * k];
});

/** a closed line made smaller by d; it has to run anticlockwise */
export const within = (points: V2[], d: number): V2[] => beside([points[points.length - 1], ...points, points[0]], d).slice(1, -1);
