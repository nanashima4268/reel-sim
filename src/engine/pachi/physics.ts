/**
 * Steel balls on a nailed board: every win of a pachinko machine is decided here, so it is part of
 * the engine. Units are mm, s and rad; x right, y up, z from the board towards the glass.
 *
 * Same input => same result on every device: only + - * / and Math.sqrt are used, whose results
 * IEEE 754 fixes. Do not call Math.sin, cos, pow or hypot here or in a board layout.
 */

export const BALL_R = 5.5;
export const STEP = 1 / 2000;
const G = 9806.65;
/** below this closing speed a touch does not bounce, so balls can roll and rest */
const REST = 25;
/** on a rail, a closing speed under this share of the speed is sliding, not a hit */
const GRAZE = 0.02;
/** a solid sphere: inertia / (mass * radius^2) */
const INERTIA = 0.4;

export interface Material {
  /** bounce of a slow touch, and the closing speed (mm/s) above which it falls with the fourth root of the speed */
  e: number;
  knee: number;
  mu: number;
}

/**
 * A nail: a cylinder with a round head, that leaves the board at (x, y) and on its way to the glass goes `tx` mm to the
 * right and `ty` mm up per mm (0 and the tuning's `lift` if not given). No two real nails lean quite alike.
 */
export interface Nail {
  x: number;
  y: number;
  tx?: number;
  ty?: number;
}
/** A straight wall seen from the front, as deep as the gap; `w` is half its thickness. */
export interface Wall {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  w?: number;
  /** a straight part of a rail: no thickness, the rail's material */
  rail?: boolean;
  /** rubber, which swallows a fast ball's blow */
  soft?: boolean;
  /** blocks only balls that have entered the field (the flap at the end of the rail) */
  flap?: boolean;
  /** present only while this door is shut */
  door?: string;
}
/** A circular rail, from direction a to direction b anticlockwise (unit vectors); under half a turn. */
export interface Rail {
  x: number;
  y: number;
  r: number;
  ax: number;
  ay: number;
  bx: number;
  by: number;
}
/** A mouth that a ball falls through from above. */
export interface Mouth {
  id: string;
  x0: number;
  x1: number;
  y: number;
  /** the ball goes on falling (a gate) */
  pass?: boolean;
  /** takes balls only while this door is open */
  door?: string;
}
export interface Wheel {
  x: number;
  y: number;
  /** the disc in front, which balls pass behind, and the depth of its back and front (mm above the board) */
  r: number;
  back: number;
  front: number;
  /** what the balls strike behind it: a drum, and the vanes' tips on it */
  hub: number;
  tip: number;
  vanes: number;
}

export interface Board {
  nails: Nail[];
  walls: Wall[];
  rails: Rail[];
  mouths: Mouth[];
  wheels: Wheel[];
  /** the rail's muzzle, and the unit direction a ball leaves it in */
  muzzle: { x: number; y: number; dx: number; dy: number };
  /** a ball right of and above this point has entered the field */
  entry: { x: number; y: number };
  /** below this a ball that has not entered has rolled back */
  foul: number;
}

export interface Tuning {
  /** between board and glass */
  gap: number;
  nailR: number;
  /** how far a nail rises per mm of depth, unless it says so itself */
  lift: number;
  /** the round head at the nail's end: its radius, and its middle above the board */
  headR: number;
  headZ: number;
  /** backward lean of the machine, as a share of gravity pulling towards the board */
  lean: number;
  nail: Material;
  plastic: Material;
  rubber: Material;
  rail: Material;
  /** the board's face and the glass */
  pane: Material;
  ball: Material;
  /** a wheel's moment of inertia over the ball's mass (mm^2) and the share of its spin it loses per second */
  wheelI: number;
  wheelDrag: number;
}

export const TUNING: Tuning = {
  gap: 19,
  nailR: 0.95,
  lift: 0.087,
  headR: 2.15,
  headZ: 16.2,
  lean: 0.017,
  // the nail's is measured, the plastic's roughly, the pane's fitted to how deep balls strike; the others are assumed
  // (docs/research/pachinko-board.md)
  nail: { e: 0.87, knee: 500, mu: 0.1 },
  plastic: { e: 0.6, knee: 250, mu: 0.15 },
  rubber: { e: 0.4, knee: 1500, mu: 0.3 },
  rail: { e: 0.35, knee: 1000, mu: 0.1 },
  pane: { e: 0.88, knee: 1000, mu: 0.1 },
  ball: { e: 0.9, knee: 2000, mu: 0.08 },
  wheelI: 40,
  wheelDrag: 1.5,
};

export class Ball {
  id: number;
  x: number;
  y: number;
  z: number;
  vx = 0;
  vy = 0;
  vz = 0;
  wx = 0;
  wy = 0;
  wz = 0;
  age = 0;
  /** height when the mouths were last looked at: balls also push each other over the line */
  seen: number;
  entered = false;
  constructor(id: number, x: number, y: number, z: number) {
    this.id = id;
    this.x = x;
    this.y = y;
    this.z = z;
    this.seen = y;
  }
}

/** kind of thing touched, for sound and checks */
export type Touch = 'nail' | 'wall' | 'rail' | 'wheel' | 'ball' | 'pane';
export interface Listener {
  /** closing speed in mm/s; called before the bounce is applied */
  touch?(b: Ball, what: Touch, speed: number, nx: number, ny: number): void;
  /** how deep two things overlapped before they were parted (mm) */
  overlap?(b: Ball, what: Touch, depth: number): void;
}

const KIND = { nail: 0, wall: 1, rail: 2, head: 3 } as const;
interface Solid {
  kind: 0 | 1 | 2 | 3;
  what: Touch;
  mat: Material;
  /** nail: x, y, tx, ty; its head: x, y; wall: x0, y0, dx, dy; rail: centre, a, b */
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  /** contact distance from the axis, line or middle; the rail's radius */
  m: number;
  /** wall: 1 / length^2; nail: 1 / (1 + tx^2 + ty^2) */
  inv: number;
  flap: boolean;
  door: string;
}
const CELL = 5;
const SPAN = 480;
const COLS = SPAN / CELL;

export class World {
  readonly board: Board;
  readonly t: Tuning;
  balls: Ball[] = [];
  /** each wheel's direction (unit vector) and spin */
  spins: { cx: number; cy: number; w: number }[];
  open = new Set<string>();
  listener: Listener | null = null;
  private solids: Solid[] = [];
  private grid: Solid[][] = [];
  /** the nails' heads apart: only a ball near the glass can reach them */
  private heads: Solid[][] = [];
  private readonly headLow: number;
  nextId = 0;
  /** unit directions of the vanes, before the wheel turns */
  private vanes: { x: number; y: number }[][];
  private readonly h: number;
  /** the way out of the solid that `reach` last looked at */
  private nx = 0;
  private ny = 0;
  private nz = 0;

  constructor(board: Board, tuning: Tuning = TUNING, h = STEP) {
    this.board = board;
    this.t = tuning;
    this.h = h;
    this.headLow = tuning.headZ - BALL_R - tuning.headR;
    this.spins = board.wheels.map(() => ({ cx: 1, cy: 0, w: 0 }));
    this.vanes = board.wheels.map((w) => vaneDirections(w.vanes));
    const { nail, plastic, rubber, rail } = tuning;
    const none = { c: 0, d: 0, e: 0, f: 0, inv: 0, flap: false, door: '' };
    for (const n of board.nails) {
      const { tx = 0, ty = tuning.lift } = n;
      this.solids.push({ ...none, kind: KIND.nail, what: 'nail', mat: nail, a: n.x, b: n.y, c: tx, d: ty, m: BALL_R + tuning.nailR, inv: 1 / (1 + tx * tx + ty * ty) });
      this.solids.push({ ...none, kind: KIND.head, what: 'nail', mat: nail, a: n.x + tx * tuning.headZ, b: n.y + ty * tuning.headZ, m: BALL_R + tuning.headR });
    }
    for (const w of board.walls) {
      const dx = w.x1 - w.x0;
      const dy = w.y1 - w.y0;
      const m = BALL_R + (w.rail ? 0 : (w.w ?? 0.75));
      this.solids.push({ ...none, kind: KIND.wall, what: w.rail ? 'rail' : 'wall', mat: w.rail ? rail : w.soft ? rubber : plastic, a: w.x0, b: w.y0, c: dx, d: dy, m, inv: 1 / (dx * dx + dy * dy), flap: !!w.flap, door: w.door ?? '' });
    }
    for (const r of board.rails) this.solids.push({ ...none, kind: KIND.rail, what: 'rail', mat: rail, a: r.x, b: r.y, c: r.ax, d: r.ay, e: r.bx, f: r.by, m: r.r });
    this.index();
  }

  /** which solids a ball centred in each cell can touch */
  private index(): void {
    // half a cell's diagonal, and a little for a ball that others have pushed
    const slack = CELL * 0.7072 + 0.5;
    const cell = (v: number) => Math.max(0, Math.min(COLS - 1, Math.floor((v + SPAN / 2) / CELL)));
    for (let k = 0; k < COLS * COLS; k++) {
      this.grid.push([]);
      this.heads.push([]);
    }
    for (const s of this.solids) {
      // a nail is seen from the front as the line from its foot to where it would meet the glass
      const nail = s.kind === KIND.nail;
      const wall = s.kind === KIND.wall;
      const reach = s.m + slack + (s.kind === KIND.rail ? BALL_R : 0);
      const long = nail ? this.t.gap : wall ? 1 : 0;
      const [x1, y1] = [s.a + s.c * long, s.b + s.d * long];
      for (let j = cell(Math.min(s.b, y1) - reach); j <= cell(Math.max(s.b, y1) + reach); j++)
        for (let i = cell(Math.min(s.a, x1) - reach); i <= cell(Math.max(s.a, x1) + reach); i++) {
          let dx = -SPAN / 2 + (i + 0.5) * CELL - s.a;
          let dy = -SPAN / 2 + (j + 0.5) * CELL - s.b;
          if (nail && s.inv < 1) {
            const u = Math.max(0, Math.min(long, (dx * s.c + dy * s.d) / (s.c * s.c + s.d * s.d)));
            dx -= s.c * u;
            dy -= s.d * u;
          } else if (wall) {
            const u = clamp((dx * s.c + dy * s.d) * s.inv);
            dx -= s.c * u;
            dy -= s.d * u;
          }
          const d2 = dx * dx + dy * dy;
          if (d2 >= reach * reach) continue;
          if (s.kind === KIND.rail && d2 < (s.m - BALL_R - slack) * (s.m - BALL_R - slack)) continue;
          (s.kind === KIND.head ? this.heads : this.grid)[j * COLS + i].push(s);
        }
    }
  }

  /** send a ball up the rail at `speed` mm/s */
  launch(speed: number): Ball {
    const m = this.board.muzzle;
    const b = this.add(m.x, m.y);
    b.vx = m.dx * speed;
    b.vy = m.dy * speed;
    return b;
  }

  add(x: number, y: number, z = this.t.gap / 2): Ball {
    const b = new Ball(this.nextId++, x, y, z);
    this.balls.push(b);
    return b;
  }

  /** put back what a save holds */
  restore(balls: Ball[], nextId: number, spins: World['spins']): void {
    this.balls = balls.map((b) => Object.assign(new Ball(b.id, b.x, b.y, b.z), b));
    this.nextId = nextId;
    this.spins = spins.map((s) => ({ ...s }));
  }

  /** one step; returns the balls that left the board and through what ('foul' for one that rolled back) */
  step(): { ball: Ball; id: string }[] {
    const { h, t } = this;
    const half = (G * h) / 2;
    const out: { ball: Ball; id: string }[] = [];
    for (let i = 0; i < this.spins.length; i++) {
      const s = this.spins[i];
      s.w -= s.w * t.wheelDrag * h;
      const a = s.w * h;
      const cx = s.cx - s.cy * a;
      const cy = s.cy + s.cx * a;
      const k = 1 / Math.sqrt(cx * cx + cy * cy);
      s.cx = cx * k;
      s.cy = cy * k;
    }
    for (const b of this.balls) {
      b.x += b.vx * h;
      b.y += (b.vy - half) * h;
      b.z += (b.vz - half * t.lean) * h;
      b.vy -= G * h;
      b.vz -= G * t.lean * h;
      b.age += h;
      if (b.z < BALL_R || b.z > t.gap - BALL_R) this.touchPane(b);
      this.touchSolids(b);
      for (let i = 0; i < this.spins.length; i++) this.touchWheel(b, i);
      if (!b.entered && b.x > this.board.entry.x && b.y > this.board.entry.y) b.entered = true;
      if (!b.entered && b.y < this.board.foul && b.vy < 0) {
        out.push({ ball: b, id: 'foul' });
        continue;
      }
      const y0 = b.seen;
      b.seen = b.y;
      for (const m of this.board.mouths)
        if (y0 >= m.y && b.y < m.y && b.x > m.x0 && b.x < m.x1 && b.entered && (!m.door || this.open.has(m.door))) {
          out.push({ ball: b, id: m.id });
          break;
        }
    }
    this.touchBalls();
    if (out.length) {
      const gone = new Set(out.filter((o) => o.id === 'foul' || !this.board.mouths.find((m) => m.id === o.id)!.pass).map((o) => o.ball));
      if (gone.size) this.balls = this.balls.filter((b) => !gone.has(b));
    }
    return out;
  }

  private touchPane(b: Ball): void {
    const low = b.z < BALL_R;
    this.nx = 0;
    this.ny = 0;
    this.nz = low ? 1 : -1;
    this.hit(b, low ? BALL_R - b.z : b.z - this.t.gap + BALL_R, this.t.pane, 'pane', null);
  }

  private touchSolids(b: Ball): void {
    const i = Math.floor((b.x + SPAN / 2) / CELL);
    const j = Math.floor((b.y + SPAN / 2) / CELL);
    if (i < 0 || j < 0 || i >= COLS || j >= COLS) return;
    for (const s of this.grid[j * COLS + i]) {
      if ((s.flap && !b.entered) || (s.door && this.open.has(s.door))) continue;
      const depth = this.reach(b, s);
      if (depth > 0) this.hit(b, depth, s.mat, s.what, s);
    }
    if (b.z < this.headLow) return;
    for (const s of this.heads[j * COLS + i]) {
      const depth = this.reach(b, s);
      if (depth > 0) this.hit(b, depth, s.mat, s.what, s);
    }
  }

  /** how deep the ball is in a solid (0 or less: it does not touch); leaves the way out in nx, ny, nz if it is that near */
  private reach(b: Ball, s: Solid, near = 0): number {
    let dx = b.x - s.a;
    let dy = b.y - s.b;
    let dz = 0;
    let m = s.m;
    if (s.kind === KIND.nail) {
      // from the nearest point of the axis (tx, ty, 1): the part along the axis is taken off
      const along = (dx * s.c + dy * s.d + b.z) * s.inv;
      dx -= s.c * along;
      dy -= s.d * along;
      dz = b.z - along;
    } else if (s.kind === KIND.head) {
      dz = b.z - this.t.headZ;
    } else if (s.kind === KIND.wall) {
      const u = clamp((dx * s.c + dy * s.d) * s.inv);
      dx -= s.c * u;
      dy -= s.d * u;
    } else {
      // past an end (right of a, or left of b) the end itself is touched
      const pastA = s.c * dy - s.d * dx < 0;
      if (pastA || dx * s.f - dy * s.e < 0) {
        dx -= m * (pastA ? s.c : s.e);
        dy -= m * (pastA ? s.d : s.f);
        m = BALL_R;
      } else {
        const d = Math.sqrt(dx * dx + dy * dy);
        const off = d - m;
        const side = off < 0 ? -1 : 1;
        this.nx = (side * dx) / d;
        this.ny = (side * dy) / d;
        this.nz = 0;
        return BALL_R - side * off;
      }
    }
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 >= (m + near) * (m + near) || d2 === 0) return 0;
    const d = Math.sqrt(d2);
    this.nx = dx / d;
    this.ny = dy / d;
    this.nz = dz / d;
    return m - d;
  }

  private touchWheel(b: Ball, i: number): void {
    const w = this.board.wheels[i];
    const dx = b.x - w.x;
    const dy = b.y - w.y;
    const reach = w.r + BALL_R;
    const d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return;
    if (b.z + BALL_R > w.back) this.touchDisc(b, w, dx, dy, Math.sqrt(d2));
    const s = this.spins[i];
    for (const v of this.vanes[i]) {
      const vx = v.x * s.cx - v.y * s.cy;
      const vy = v.x * s.cy + v.y * s.cx;
      let u = dx * vx + dy * vy;
      u = u < 0 ? 0 : u > w.tip ? w.tip : u;
      const px = dx - vx * u;
      const py = dy - vy * u;
      const q = px * px + py * py;
      const m = BALL_R + 0.6;
      if (q >= m * m || q === 0) continue;
      const d = Math.sqrt(q);
      this.hitWheel(b, i, px / d, py / d, m - d, vx * u, vy * u);
    }
    const m = w.hub + BALL_R;
    if (d2 < m * m && d2 > 0) {
      const d = Math.sqrt(d2);
      this.nx = dx / d;
      this.ny = dy / d;
      this.nz = 0;
      this.hit(b, m - d, this.t.plastic, 'wheel', null);
    }
  }

  /** the disc is smooth and light: a ball that comes too near the glass is turned aside by its rim, or pressed in behind it */
  private touchDisc(b: Ball, w: Wheel, dx: number, dy: number, d: number): void {
    if (d <= w.r) {
      this.nx = 0;
      this.ny = 0;
      this.nz = -1;
      this.hit(b, b.z + BALL_R - w.back, this.t.plastic, 'wheel', null);
      return;
    }
    const px = dx - (dx / d) * w.r;
    const py = dy - (dy / d) * w.r;
    const pz = b.z - (b.z < w.back ? w.back : b.z > w.front ? w.front : b.z);
    const q = px * px + py * py + pz * pz;
    if (q >= BALL_R * BALL_R || q === 0) return;
    const m = Math.sqrt(q);
    this.nx = px / m;
    this.ny = py / m;
    this.nz = pz / m;
    this.hit(b, BALL_R - m, this.t.plastic, 'wheel', null);
  }

  /** a touch on a turning vane at (ax, ay) from the hub: the push is shared with the wheel */
  private hitWheel(b: Ball, i: number, nx: number, ny: number, depth: number, ax: number, ay: number): void {
    const s = this.spins[i];
    this.listener?.overlap?.(b, 'wheel', depth);
    b.x += nx * depth;
    b.y += ny * depth;
    const arm = ax * ny - ay * nx;
    const vn = b.vx * nx + b.vy * ny - s.w * arm;
    if (vn >= 0) return;
    this.listener?.touch?.(b, 'wheel', -vn, nx, ny);
    const j = (-(1 + bounce(this.t.plastic, -vn)) * vn) / (1 + (arm * arm) / this.t.wheelI);
    b.vx += nx * j;
    b.vy += ny * j;
    s.w -= (arm * j) / this.t.wheelI;
  }

  /** bounce a ball off the surface `reach` found, and let friction turn it */
  private hit(b: Ball, depth: number, m: Material, what: Touch, s: Solid | null): void {
    this.listener?.overlap?.(b, what, depth);
    // Back to where the ball met the surface, and on from there after the bounce: the way out from inside a thin nail
    // is not the one the ball struck, and would turn it by some degrees more the longer the step is.
    let late = 0;
    const into = b.vx * this.nx + b.vy * this.ny + b.vz * this.nz;
    if (depth <= -into * this.h) {
      late = -depth / into;
      b.x -= b.vx * late;
      b.y -= b.vy * late;
      b.z -= b.vz * late;
      depth = s ? this.reach(b, s, 1) : 0;
    }
    const { nx, ny, nz } = this;
    if (depth > 0) {
      b.x += nx * depth;
      b.y += ny * depth;
      b.z += nz * depth;
    }
    this.bounceOff(b, nx, ny, nz, m, what);
    b.x += b.vx * late;
    b.y += b.vy * late;
    b.z += b.vz * late;
  }

  private bounceOff(b: Ball, nx: number, ny: number, nz: number, m: Material, what: Touch): void {
    const vn = b.vx * nx + b.vy * ny + b.vz * nz;
    if (vn >= 0) return;
    this.listener?.touch?.(b, what, -vn, nx, ny);
    // sliding along a curve closes on it a little every step: turn the velocity instead of cutting it,
    // or the ball would lose speed that depends on the step
    const v2 = b.vx * b.vx + b.vy * b.vy + b.vz * b.vz;
    const graze = what === 'rail' && vn * vn < GRAZE * GRAZE * v2;
    const j = -(1 + (graze ? 0 : bounce(m, -vn))) * vn;
    // velocity of the touching point along the surface: v - vn n - R (w x n)
    const tx = b.vx - vn * nx - BALL_R * (b.wy * nz - b.wz * ny);
    const ty = b.vy - vn * ny - BALL_R * (b.wz * nx - b.wx * nz);
    const tz = b.vz - vn * nz - BALL_R * (b.wx * ny - b.wy * nx);
    b.vx += nx * j;
    b.vy += ny * j;
    b.vz += nz * j;
    if (graze) {
      const k = Math.sqrt(v2 / (v2 - vn * vn));
      b.vx *= k;
      b.vy *= k;
      b.vz *= k;
    }
    const slip = Math.sqrt(tx * tx + ty * ty + tz * tz);
    if (slip < 1e-9) return;
    const stick = (slip * INERTIA) / (1 + INERTIA);
    const f = (m.mu * j < stick ? m.mu * j : stick) / slip;
    b.vx -= tx * f;
    b.vy -= ty * f;
    b.vz -= tz * f;
    // torque of the friction -t f at -R n
    const k = f / (INERTIA * BALL_R);
    b.wx += (ny * tz - nz * ty) * k;
    b.wy += (nz * tx - nx * tz) * k;
    b.wz += (nx * ty - ny * tx) * k;
  }

  private touchBalls(): void {
    const { balls } = this;
    const m = this.t.ball;
    for (let i = 1; i < balls.length; i++)
      for (let j = 0; j < i; j++) {
        const a = balls[i];
        const b = balls[j];
        const dx = a.x - b.x;
        if (dx >= 2 * BALL_R || dx <= -2 * BALL_R) continue;
        const dy = a.y - b.y;
        if (dy >= 2 * BALL_R || dy <= -2 * BALL_R) continue;
        const dz = a.z - b.z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= 4 * BALL_R * BALL_R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const nz = dz / d;
        const p = BALL_R - d / 2;
        this.listener?.overlap?.(a, 'ball', 2 * p);
        a.x += nx * p;
        a.y += ny * p;
        a.z += nz * p;
        b.x -= nx * p;
        b.y -= ny * p;
        b.z -= nz * p;
        const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny + (a.vz - b.vz) * nz;
        if (vn >= 0) continue;
        this.listener?.touch?.(a, 'ball', -vn, nx, ny);
        const q = (-(1 + bounce(m, -vn)) * vn) / 2;
        a.vx += nx * q;
        a.vy += ny * q;
        a.vz += nz * q;
        b.vx -= nx * q;
        b.vy -= ny * q;
        b.vz -= nz * q;
      }
  }
}

const clamp = (u: number) => (u < 0 ? 0 : u > 1 ? 1 : u);

/** a hit that dents the metal gives back a share that falls with speed^(-1/4) */
export const bounce = (m: Material, speed: number) => (speed < REST ? 0 : speed <= m.knee ? m.e : m.e * Math.sqrt(Math.sqrt(m.knee / speed)));

/** n directions evenly around a circle, without trigonometry (3, 4 or 6) */
function vaneDirections(n: number): { x: number; y: number }[] {
  const s = Math.sqrt(3) / 2;
  const six = [{ x: 1, y: 0 }, { x: 0.5, y: s }, { x: -0.5, y: s }, { x: -1, y: 0 }, { x: -0.5, y: -s }, { x: 0.5, y: -s }];
  if (n === 6) return six;
  if (n === 3) return [six[0], six[2], six[4]];
  if (n === 4) return [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  throw new Error(`a wheel of ${n} vanes`);
}
