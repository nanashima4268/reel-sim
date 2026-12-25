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
  private readonly at: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly tint: number[] = [];
  private readonly stuff: number[] = [];
  private readonly c = new T.Color();

  /** `place`: a matrix, or a position; `flat`: every face a plane of its own */
  add(geo: T.BufferGeometry, tint: string, s: Stuff = {}, place?: T.Matrix4 | V3, flat = false) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (place) g.applyMatrix4(place instanceof T.Matrix4 ? place : new T.Matrix4().makeTranslation(...place));
    if (flat || !g.attributes.normal) g.computeVertexNormals();
    const { position, normal, uv } = g.attributes;
    this.c.set(tint);
    for (let i = 0; i < position.count; i++) {
      this.at.push(position.getX(i), position.getY(i), position.getZ(i));
      this.normal.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.uv.push(uv ? uv.getX(i) : 0, uv ? uv.getY(i) : 0);
      this.tint.push(this.c.r, this.c.g, this.c.b);
      this.stuff.push(s.shine ?? 0, s.glow ?? 0, s.plate ?? 0, s.snow ?? 0);
    }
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
    const g = new T.BufferGeometry();
    for (const [name, list, n] of [['position', this.at, 3], ['normal', this.normal, 3], ['uv', this.uv, 2], ['tint', this.tint, 3], ['stuff', this.stuff, 4]] as const) g.setAttribute(name, new T.Float32BufferAttribute(list, n));
    return g;
  }
}

export const at = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | V3 = 1) =>
  new T.Matrix4().compose(new T.Vector3(x, y, z), new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz)), typeof s === 'number' ? new T.Vector3(s, s, s) : new T.Vector3(...s));
