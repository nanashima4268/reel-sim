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
  /** bounce at low speed, and the closing speed (mm/s) above which it starts to fall */
  e: number;
  knee: number;
  mu: number;
}

/** A nail: a cylinder that leaves the board at (x, y) and rises by `lift` mm per mm towards the glass. */
export interface Nail {
  x: number;
  y: number;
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
  /** vane tips and hub */
  r: number;
  hub: number;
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
  /** the nail's rise per mm of depth */
  lift: number;
  /** backward lean of the machine, as a share of gravity pulling towards the board */
  lean: number;
  nail: Material;
  plastic: Material;
  rail: Material;
  ball: Material;
  /** a wheel's moment of inertia over the ball's mass (mm^2) and the share of its spin it loses per second */
  wheelI: number;
  wheelDrag: number;
}

export const TUNING: Tuning = {
  gap: 19,
  nailR: 0.95,
  lift: 0.087,
  lean: 0.017,
  nail: { e: 0.78, knee: 450, mu: 0.12 },
  plastic: { e: 0.5, knee: 600, mu: 0.15 },
  rail: { e: 0.35, knee: 1000, mu: 0.1 },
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

const KIND = { nail: 0, wall: 1, rail: 2 } as const;
interface Solid {
  kind: 0 | 1 | 2;
  /** nail: x, y; wall: x0, y0, dx, dy; rail: centre, a, b */
  a: number;
  b: number;
  c: number;
  d: number;
  e: number;
  f: number;
  /** contact distance from the axis or line; the rail's radius */
  m: number;
  /** wall: 1 / length^2 */
  inv: number;
  rail: boolean;
  flap: boolean;
  door: string;
}
const CELL = 10;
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
  nextId = 0;
  /** unit directions of the vanes, before the wheel turns */
  private vanes: { x: number; y: number }[][];
  private readonly nailK: number;
  private readonly h: number;

  constructor(board: Board, tuning: Tuning = TUNING, h = STEP) {
    this.board = board;
    this.t = tuning;
    this.h = h;
    this.nailK = 1 / Math.sqrt(1 + tuning.lift * tuning.lift);
    this.spins = board.wheels.map(() => ({ cx: 1, cy: 0, w: 0 }));
    this.vanes = board.wheels.map((w) => vaneDirections(w.vanes));
    const none = { e: 0, f: 0, inv: 0, rail: false, flap: false, door: '' };
    for (const n of board.nails) this.solids.push({ ...none, kind: KIND.nail, a: n.x, b: n.y, c: 0, d: 0, m: BALL_R + tuning.nailR });
    for (const w of board.walls) {
      const dx = w.x1 - w.x0;
      const dy = w.y1 - w.y0;
      this.solids.push({ ...none, kind: KIND.wall, a: w.x0, b: w.y0, c: dx, d: dy, m: BALL_R + (w.rail ? 0 : (w.w ?? 0.75)), inv: 1 / (dx * dx + dy * dy), rail: !!w.rail, flap: !!w.flap, door: w.door ?? '' });
    }
    for (const r of board.rails) this.solids.push({ ...none, kind: KIND.rail, a: r.x, b: r.y, c: r.ax, d: r.ay, e: r.bx, f: r.by, m: r.r });
    this.index();
  }

  /** which solids a ball centred in each cell can touch */
  private index(): void {
    const slack = CELL * 0.7072 + 1.5;
    for (let j = 0; j < COLS; j++)
      for (let i = 0; i < COLS; i++) {
        const x = -SPAN / 2 + (i + 0.5) * CELL;
        const y = -SPAN / 2 + (j + 0.5) * CELL;
        this.grid.push(
          this.solids.filter((s) => {
            if (s.kind === KIND.nail) {
              const dx = x - s.a;
              const dy = y - s.b;
              const reach = s.m + slack + this.t.lift * this.t.gap;
              return dx * dx + dy * dy < reach * reach;
            }
            if (s.kind === KIND.wall) {
              const u = clamp(((x - s.a) * s.c + (y - s.b) * s.d) * s.inv);
              const dx = x - s.a - s.c * u;
              const dy = y - s.b - s.d * u;
              return dx * dx + dy * dy < (s.m + slack) * (s.m + slack);
            }
            const dx = x - s.a;
            const dy = y - s.b;
            const off = Math.sqrt(dx * dx + dy * dy) - s.m;
            return off < BALL_R + slack && off > -BALL_R - slack;
          }),
        );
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
      b.vy -= G * h;
      b.vz -= G * t.lean * h;
      b.x += b.vx * h;
      b.y += b.vy * h;
      b.z += b.vz * h;
      b.age += h;
      if (b.z < BALL_R) this.hit(b, 0, 0, 1, BALL_R - b.z, t.plastic, 'pane');
      else if (b.z > t.gap - BALL_R) this.hit(b, 0, 0, -1, b.z - t.gap + BALL_R, t.plastic, 'pane');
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

  private touchSolids(b: Ball): void {
    const i = Math.floor((b.x + SPAN / 2) / CELL);
    const j = Math.floor((b.y + SPAN / 2) / CELL);
    if (i < 0 || j < 0 || i >= COLS || j >= COLS) return;
    const { lift, nail, plastic, rail } = this.t;
    for (const s of this.grid[j * COLS + i]) {
      if (s.kind === KIND.nail) {
        // from the nearest point of the axis (0, lift, 1): the part along the axis is taken off
        const dx = b.x - s.a;
        const dy = b.y - s.b;
        const k = this.nailK * this.nailK;
        const along = (dy * lift + b.z) * k;
        const ny = dy - lift * along;
        const nz = b.z - along;
        const d2 = dx * dx + ny * ny + nz * nz;
        if (d2 >= s.m * s.m || d2 === 0) continue;
        const d = Math.sqrt(d2);
        this.hit(b, dx / d, ny / d, nz / d, s.m - d, nail, 'nail');
      } else if (s.kind === KIND.wall) {
        if ((s.flap && !b.entered) || (s.door && this.open.has(s.door))) continue;
        const u = clamp(((b.x - s.a) * s.c + (b.y - s.b) * s.d) * s.inv);
        const dx = b.x - s.a - s.c * u;
        const dy = b.y - s.b - s.d * u;
        const d2 = dx * dx + dy * dy;
        if (d2 >= s.m * s.m || d2 === 0) continue;
        const d = Math.sqrt(d2);
        this.hit(b, dx / d, dy / d, 0, s.m - d, s.rail ? rail : plastic, s.rail ? 'rail' : 'wall');
      } else {
        const dx = b.x - s.a;
        const dy = b.y - s.b;
        // past an end (right of a, or left of b) the end itself is touched
        const pastA = s.c * dy - s.d * dx < 0;
        if (pastA || dx * s.f - dy * s.e < 0) {
          const ex = b.x - s.a - s.m * (pastA ? s.c : s.e);
          const ey = b.y - s.b - s.m * (pastA ? s.d : s.f);
          const q = ex * ex + ey * ey;
          if (q >= BALL_R * BALL_R || q === 0) continue;
          const r = Math.sqrt(q);
          this.hit(b, ex / r, ey / r, 0, BALL_R - r, rail, 'rail');
          continue;
        }
        const d = Math.sqrt(dx * dx + dy * dy);
        const off = d - s.m;
        if (off >= BALL_R || off <= -BALL_R) continue;
        const side = off < 0 ? -1 : 1;
        this.hit(b, (side * dx) / d, (side * dy) / d, 0, BALL_R - side * off, rail, 'rail');
      }
    }
  }

  private touchWheel(b: Ball, i: number): void {
    const w = this.board.wheels[i];
    const dx = b.x - w.x;
    const dy = b.y - w.y;
    const reach = w.r + BALL_R + 1;
    const d2 = dx * dx + dy * dy;
    if (d2 > reach * reach) return;
    const s = this.spins[i];
    for (const v of this.vanes[i]) {
      const vx = v.x * s.cx - v.y * s.cy;
      const vy = v.x * s.cy + v.y * s.cx;
      let u = dx * vx + dy * vy;
      u = u < 0 ? 0 : u > w.r ? w.r : u;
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
      this.hit(b, dx / d, dy / d, 0, m - d, this.t.plastic, 'wheel');
    }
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

  /** part a ball from a fixed surface with normal n, bounce it, and let friction turn it */
  private hit(b: Ball, nx: number, ny: number, nz: number, depth: number, m: Material, what: Touch): void {
    this.listener?.overlap?.(b, what, depth);
    b.x += nx * depth;
    b.y += ny * depth;
    b.z += nz * depth;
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

/** faster hits bend and mark the metal, and bounce less */
export const bounce = (m: Material, speed: number) => (speed < REST ? 0 : speed <= m.knee ? m.e : (m.e * m.knee) / speed);

/** n directions evenly around a circle, without trigonometry (3, 4 or 6) */
function vaneDirections(n: number): { x: number; y: number }[] {
  const s = Math.sqrt(3) / 2;
  const six = [{ x: 1, y: 0 }, { x: 0.5, y: s }, { x: -0.5, y: s }, { x: -1, y: 0 }, { x: -0.5, y: -s }, { x: 0.5, y: -s }];
  if (n === 6) return six;
  if (n === 3) return [six[0], six[2], six[4]];
  if (n === 4) return [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];
  throw new Error(`a wheel of ${n} vanes`);
}
