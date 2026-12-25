import * as T from 'three';

/** what a part is made of: how it shines, how much light it gives off, how much of the plating shows on it, whether snow lies on it */
export interface Stuff {
  shine?: number;
  glow?: number;
  plate?: number;
  snow?: number;
}
type V3 = [number, number, number];

/** Many small parts in one geometry, so that a ship or an ornament is one drawing. Attributes: tint, stuff. */
export class Parts {
  private readonly list: { g: T.BufferGeometry; tint: [number, number, number]; stuff: [number, number, number, number] }[] = [];
  private readonly c = new T.Color();

  /** `place`: a matrix, or a position; `flat`: every face a plane of its own */
  add(geo: T.BufferGeometry, tint: string, s: Stuff = {}, place?: T.Matrix4 | V3, flat = false) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (place) g.applyMatrix4(place instanceof T.Matrix4 ? place : new T.Matrix4().makeTranslation(...place));
    if (flat || !g.attributes.normal) g.computeVertexNormals();
    this.c.set(tint);
    this.list.push({ g, tint: [this.c.r, this.c.g, this.c.b], stuff: [s.shine ?? 0, s.glow ?? 0, s.plate ?? 0, s.snow ?? 0] });
    return this;
  }
  /** a box with its edges cut, its uv in units of length so that plating keeps its size */
  box(w: number, h: number, d: number, tint: string, s: Stuff = {}, place?: T.Matrix4 | V3, cut = Math.min(w, h, d) * 0.12) {
    const shape = new T.Shape();
    const [x, y] = [w / 2 - cut, h / 2 - cut];
    shape.moveTo(-x, -y).lineTo(x, -y).lineTo(x, y).lineTo(-x, y).closePath();
    const g = new T.ExtrudeGeometry(shape, { depth: d - 2 * cut, bevelThickness: cut, bevelSize: cut, bevelSegments: 1, steps: 1 });
    g.translate(0, 0, -d / 2 + cut);
    return this.add(g, tint, s, place);
  }
  tube(points: V3[], r: number, tint: string, s: Stuff = {}, sides = 5, steps = Math.max(1, points.length * 3 - 3)) {
    const curve = points.length === 2 ? new T.LineCurve3(new T.Vector3(...points[0]), new T.Vector3(...points[1])) : new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)), false, 'centripetal');
    return this.add(new T.TubeGeometry(curve as T.Curve<T.Vector3>, points.length === 2 ? 1 : steps, r, sides), tint, s);
  }
  build() {
    const n = this.list.reduce((sum, { g }) => sum + g.attributes.position.count, 0);
    const [position, normal, uv, tint, stuff] = [3, 3, 2, 3, 4].map((size) => new Float32Array(n * size));
    let i = 0;
    for (const { g, tint: c, stuff: k } of this.list) {
      const { position: p, normal: m, uv: u } = g.attributes;
      position.set(p.array, i * 3);
      normal.set(m.array, i * 3);
      if (u) uv.set(u.array, i * 2);
      for (let end = i + p.count; i < end; i++) {
        tint.set(c, i * 3);
        stuff.set(k, i * 4);
      }
    }
    const out = new T.BufferGeometry();
    for (const [name, list, size] of [['position', position, 3], ['normal', normal, 3], ['uv', uv, 2], ['tint', tint, 3], ['stuff', stuff, 4]] as const) out.setAttribute(name, new T.BufferAttribute(list, size));
    return out;
  }
}

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | V3 = 1) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), typeof s === 'number' ? new T.Vector3(s, s, s) : new T.Vector3(...s));
