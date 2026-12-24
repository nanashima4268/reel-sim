import * as T from 'three';

/**
 * The open chute that carries medals from the lending unit to the tray, and how they slide down it.
 * The picture (hall-lender.ts), the medals in it (medals.ts) and the tray's physics (hopper.ts) all read this.
 * The unit's own millimetres: x from the side at the machine it serves, y up from its top, z out of its front.
 * Proportions after a maker's outline drawing, bent to reach our tray (docs/research/hall.md).
 */
/** the unit's upper corner: right of the machine's middle, below its top, before its front plane */
export const LENDER_AT = { x: 240.5, down: 1.5, z: -26 };
/** height of the machines that have a tray, from the underside of the pan (chassis.ts; tested) */
export const MACHINE_H = 810;

/** middle of the floor, from inside the unit to over the right end of the tray */
const PATH = new T.CatmullRomCurve3(
  [[50, 596, 26], [50, 610, 58], [49.5, 630, 90], [45, 655, 115], [29, 680, 127], [4, 701, 123], [-26, 723, 111], [-57, 746, 99]].map(([x, y, z]) => new T.Vector3(x, -y, z)),
);
PATH.arcLengthDivisions = 400;
export const LENGTH = PATH.getLength();
/** the upper piece ends here and the lower one, a little wider and deeper, begins just before it */
export const JOINT = 0.6;
/** half the width between the walls */
export const HALF = 17.5;
const STEP_DOWN = 2.4;

export interface Frame {
  at: T.Vector3;
  /** down the chute, to its right, and away from its floor */
  along: T.Vector3;
  side: T.Vector3;
  lift: T.Vector3;
}
export function frame(t: number): Frame {
  const at = PATH.getPointAt(t);
  const along = PATH.getTangentAt(t);
  const side = new T.Vector3().crossVectors(along, new T.Vector3(0, 1, 0)).normalize();
  return { at, along, side, lift: new T.Vector3().crossVectors(side, along).normalize() };
}

/** steel on plastic, on the floor and against the wall in the bend, and the speed off the hopper (design values) */
const FRICTION = { floor: 0.3, wall: 0.3, start: 300 };
const N = 200;
/** seconds and mm/s after each of N equal lengths, from gravity and friction */
const run = (() => {
  const seconds = [0];
  const speed = [FRICTION.start];
  const ds = LENGTH / N;
  for (let i = 0; i < N; i++) {
    const a = PATH.getTangentAt(i / N);
    const b = PATH.getTangentAt((i + 1) / N);
    const turn = Math.abs(Math.atan2(a.x * b.z - a.z * b.x, a.x * b.x + a.z * b.z)) / ds;
    const v = speed[i];
    const pull = 9807 * (-a.y - FRICTION.floor * Math.hypot(a.x, a.z)) - FRICTION.wall * turn * v * v;
    speed.push(Math.sqrt(Math.max(120 ** 2, v * v + 2 * pull * ds)));
    seconds.push(seconds[i] + (2 * ds) / (v + speed[i + 1]));
  }
  return { seconds, speed };
})();
/** how long a medal takes from the hopper to the lip */
export const SLIDE_MS = run.seconds[N] * 1000;
/** its speed there, mm/s */
export const LIP_SPEED = run.speed[N];

const basis = new T.Matrix4();
const turnQ = new T.Quaternion();
/** where medal `id` is `ms` after it left the hopper: flat on the floor, thrown against the outer wall in the bend */
export function sliding(id: number, ms: number, position: T.Vector3, rotation: T.Quaternion): Frame {
  const s = Math.min(Math.max(ms / 1000, 0), run.seconds[N]);
  let i = 1;
  while (i < N && run.seconds[i] < s) i++;
  const t = (i - 1 + (s - run.seconds[i - 1]) / (run.seconds[i] - run.seconds[i - 1])) / N;
  const f = frame(Math.min(1, Math.max(0, t)));
  const angle = id * 2.399963;
  const bend = T.MathUtils.smoothstep(t, 0.3, 0.55) * (1 - 0.6 * T.MathUtils.smoothstep(t, 0.75, 1));
  // 25 mm of medal between walls 35 mm apart: 5 mm to either side
  const across = T.MathUtils.lerp(4 * Math.sin(angle), -4.4, bend);
  // off the hopper it is still tipping, and it chatters over the joint
  const tip = 0.45 * Math.sin(angle * 1.7) * (1 - T.MathUtils.smoothstep(t, 0, 0.22)) + 0.05 * Math.sin(s * 160 + angle);
  const up = 1.7 + 12.5 * Math.abs(Math.sin(tip)) - STEP_DOWN * T.MathUtils.smoothstep(t, JOINT, JOINT + 0.05);
  position.copy(f.at).addScaledVector(f.side, across).addScaledVector(f.lift, up);
  rotation.setFromRotationMatrix(basis.makeBasis(f.side, f.lift, f.along.clone().negate()));
  rotation.multiply(turnQ.setFromAxisAngle(X, tip)).multiply(turnQ.setFromAxisAngle(Y, angle + (3 + 2 * Math.sin(angle)) * s * 2));
  return f;
}
const X = new T.Vector3(1, 0, 0);
const Y = new T.Vector3(0, 1, 0);

/** from the unit's millimetres to the tray's (BASE.pan) */
export const toTray = (p: T.Vector3) => p.set(p.x + LENDER_AT.x, p.y + MACHINE_H - LENDER_AT.down, p.z + LENDER_AT.z);

type Point = [number, number];
/** the walls and floor in section, right and up; points are doubled where the edge is to stay sharp */
function section(half: number, wall: number): Point[] {
  const o = half + 2;
  const round = (cx: number, cy: number, r: number, from: number, to: number): Point[] =>
    Array.from({ length: 5 }, (_, i): Point => [cx + r * Math.cos(from + ((to - from) * i) / 4), cy + r * Math.sin(from + ((to - from) * i) / 4)]);
  const { PI } = Math;
  const ribs: Point[] = [];
  for (const x of [9, 3, -3, -9]) ribs.push([x + 1.1, 0], [x + 0.5, 0.8], [x - 0.5, 0.8], [x - 1.1, 0]);
  return [
    [-o, wall], ...round(-o + 5, 3, 5, PI, 1.5 * PI), ...round(o - 5, 3, 5, 1.5 * PI, 2 * PI), [o, wall],
    [o, wall], [half, wall], [half, wall], ...round(half - 4, 4, 4, 0, -PI / 2), ...ribs, ...round(-half + 4, 4, 4, -PI / 2, -PI), [-half, wall],
    [-half, wall], [-o, wall],
  ];
}

/** a section drawn along the path between two places, with its ends closed */
function drawn(from: number, to: number, steps: number, at: (t: number) => Point[], half: number, down = 0): T.BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const color: number[] = [];
  const v = new T.Vector3();
  const put = (f: Frame, [x, y]: Point) => {
    position.push(...v.copy(f.at).addScaledVector(f.side, x).addScaledVector(f.lift, y - down).toArray());
    // medals have rubbed the tops of the ribs, and a little of the walls, to a dull grey
    const worn = Math.abs(x) < 10.5 && y > 0.5 && y < 1 ? 7 : Math.abs(x) >= half && y > 1 && y < 9 ? 2.2 : 1;
    color.push(worn, worn, worn * 1.02);
  };
  let n = 0;
  for (let i = 0; i <= steps; i++) {
    const t = from + ((to - from) * i) / steps;
    const f = frame(t);
    const points = at(t);
    n = points.length;
    for (const p of points) put(f, p);
    if (i < steps) for (let j = 0; j < n - 1; j++) {
      const a = i * n + j;
      index.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
    }
  }
  for (const [t, last] of [[from, false], [to, true]] as const) {
    const points = at(t).filter(([x, y], i, all) => !i || Math.hypot(x - all[i - 1][0], y - all[i - 1][1]) > 0.01);
    points.pop();
    const base = position.length / 3;
    const f = frame(t);
    for (const p of points) put(f, p);
    for (const [a, b, c] of T.ShapeUtils.triangulateShape(points.map(([x, y]) => new T.Vector2(x, y)), [])) index.push(...(last ? [a, b, c] : [a, c, b]).map((k) => base + k));
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('color', new T.Float32BufferAttribute(color, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** a ring round the chute with a swollen rim: half its width, and its lowest and highest edge from the floor */
function collar(from: number, to: number, half: number, low: number, high: number): T.BufferGeometry {
  const across = 40;
  const mid = (low + high) / 2;
  const tall = (high - low) / 2;
  // round the wall of the ring: outside from the near end to the far one, back on the inside
  const wall = [[0, -1.2], [0.12, 0], [0.5, 0.5], [0.88, 0], [1, -1.2], [0.88, -2.4], [0.5, -2.6], [0.12, -2.4]];
  const frames = wall.map(([k]) => frame(from + (to - from) * k));
  const position: number[] = [];
  const index: number[] = [];
  const v = new T.Vector3();
  for (let i = 0; i < across; i++) {
    const a = (i / across) * 2 * Math.PI;
    // a rounded rectangle
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** (-1 / 5);
    wall.forEach(([, out], j) => {
      const f = frames[j];
      position.push(...v.copy(f.at).addScaledVector(f.side, c * k * (half + out)).addScaledVector(f.lift, mid + s * k * (tall + out)).toArray());
      const [n, m] = [wall.length, (i + 1) % across];
      const [p, q, r, t] = [i * n + j, i * n + ((j + 1) % n), m * n + j, m * n + ((j + 1) % n)];
      index.push(p, r, q, q, r, t);
    });
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** all of the chute: the neck's collars, the upper and the lower piece, and the pins that hold them */
export function chuteParts(): T.BufferGeometry[] {
  const parts: T.BufferGeometry[] = [];
  const { smoothstep } = T.MathUtils;
  // the walls rise out of the neck; the outer ones stay high through the bend
  parts.push(drawn(0.04, JOINT, 44, (t) => section(HALF, 13 + 5 * smoothstep(t, 0.28, 0.42) - 5 * smoothstep(t, JOINT - 0.12, JOINT - 0.05)), HALF));
  // cut away toward the lip, so that the medals leave low over the tray
  parts.push(drawn(JOINT - 0.07, 1, 30, (t) => section(HALF + 3, 19 - 13 * smoothstep(t, 0.86, 1)), HALF + 3, STEP_DOWN));
  // soft collars, each smaller than the last, that let the chute be turned
  for (const [i, t] of [0.135, 0.185, 0.235].entries()) parts.push(collar(t, t + 0.034, 25.5 - i * 1.5, -5.5 + i * 0.6, 25 - i * 2.2));
  const f = frame(JOINT - 0.035);
  for (const s of [-1, 1]) {
    const pin = new T.CylinderGeometry(3.2, 3.6, 2.4, 20);
    pin.applyQuaternion(new T.Quaternion().setFromUnitVectors(Y, f.side.clone().multiplyScalar(s)));
    pin.translate(...f.at.clone().addScaledVector(f.side, s * (HALF + 5.8)).addScaledVector(f.lift, 7).toArray());
    parts.push(pin);
  }
  for (const g of parts) if (!g.attributes.color) g.setAttribute('color', new T.Float32BufferAttribute(new Float32Array(3 * g.attributes.position.count).fill(1), 3));
  return parts;
}
