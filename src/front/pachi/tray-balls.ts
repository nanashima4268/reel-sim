import { BALL_R } from '../../engine/pachi/physics.ts';
import { FRAME as F } from './chassis.ts';
import { BOWL, bowlFloor, bowlPath, front, LEAN, MOUTH, TRAY, trayFloorAt, trayWall } from './deck-shape.ts';

/**
 * The balls lying in the two trays. Every one is a sphere that falls, rolls and piles up on the surfaces of deck-shape.ts.
 * How many there are is decided by the engine (purse.ts): they are dropped in and taken out as it says and change nothing.
 */
export const TRAY_STEP = 1 / 480;
export const MOST_TRAY = 700;
const D = 2 * BALL_R;
const G = 9806.65;
/** a ball rolling down a slope gains 5/7 of what a sliding one would */
const ROLL = 5 / 7;
/** bounce on the resin and on another ball, and the closing speed (mm/s) under which there is none */
const BOUNCE = { floor: 0.35, ball: 0.55, rest: 60 };
/** rolling on the resin, as a share of its weight that holds a ball back; and steel rubbing on steel */
const DRAG = { floor: 0.008, ball: 0.12 };
/** a ball that moved less than this (mm) in so many steps lies still; one that moved further wakes those around it */
const STILL = { travel: 0.5, steps: 48, wake: 1, deep: 0.2 };
/** where balls wedge, and how they are shaken loose: every so many steps, mm/s */
const NARROWS = [-90, 70];
const SHAKE = { every: 24, speed: 100 };
/** rounds of parting balls in one step */
const PASSES = 6;
/** where the launcher takes them */
const LEAD = TRAY.x1 - 1 - BALL_R;
/** the tray's left end: the rim stands in front of the corner */
const LEFT = TRAY.x0 + 4 + BALL_R;

export type Pan = 0 | 1; // upper, lower
export interface TrayHit {
  pan: Pan;
  on: 'pan' | 'ball';
  /** closing speed, mm/s */
  speed: number;
  x: number;
  /** s before the end of the time just gone through */
  ago: number;
}
/** the lower tray's outline as planes a ball's centre stays inside of */
const SIDES = (() => {
  const path = bowlPath();
  return path.slice(1).map(([x1, z1], i) => {
    const [x0, z0] = path[i];
    const l = Math.hypot(x1 - x0, z1 - z0);
    // the way round is from the left end along the front to the right end: inside is on the right hand
    const nx = (z1 - z0) / l, nz = -(x1 - x0) / l;
    return { nx, nz, d: nx * x0 + nz * z0 + 6 + BALL_R };
  });
})();

/** cells for finding neighbours: a grid of ball-sized squares seen from above, one for each tray */
const CELL = 11.2, COLS = 38, ROWS = 14, X0 = -262, Z0 = F.face - 12;

export class TrayBalls {
  n = 0;
  readonly x = new Float32Array(MOST_TRAY);
  readonly y = new Float32Array(MOST_TRAY);
  readonly z = new Float32Array(MOST_TRAY);
  /** balls lying on this one, for its shade */
  readonly over = new Uint8Array(MOST_TRAY);
  private readonly vx = new Float32Array(MOST_TRAY);
  private readonly vy = new Float32Array(MOST_TRAY);
  private readonly vz = new Float32Array(MOST_TRAY);
  /** where it was when it last counted as moved, for lying still and for waking others */
  private readonly sx = new Float32Array(MOST_TRAY);
  private readonly sy = new Float32Array(MOST_TRAY);
  private readonly sz = new Float32Array(MOST_TRAY);
  private readonly wx = new Float32Array(MOST_TRAY);
  private readonly wy = new Float32Array(MOST_TRAY);
  private readonly wz = new Float32Array(MOST_TRAY);
  private readonly quiet = new Uint8Array(MOST_TRAY);
  private readonly asleep = new Uint8Array(MOST_TRAY);
  private readonly pressed = new Uint8Array(MOST_TRAY);
  /** on its way down through the drain */
  private readonly falling = new Uint8Array(MOST_TRAY);
  private readonly pan = new Uint8Array(MOST_TRAY);
  private readonly head = new Int16Array(COLS * ROWS * 2);
  private readonly next = new Int16Array(MOST_TRAY);
  /** balls on their way: to be let go one after another */
  private queue: { at: number; pan: Pan; way: 'mouth' | 'hand' }[] = [];
  /** shots that found no ball at the launcher yet */
  private wanted = 0;
  /** steps for which it found none */
  private stuck = 0;
  private time = 0;
  private owed = 0;
  private seed = 20261225;
  /** the drain of the lower tray, and balls counted through it that have not fallen yet */
  open = false;
  private counted = 0;
  onHit?: (hit: TrayHit) => void;

  private random(): number {
    return (this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  }
  count(pan: Pan): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (this.pan[i] === pan && !this.falling[i]) c++;
    return c + this.queue.filter((q) => q.pan === pan).length - (pan ? this.counted : this.wanted);
  }
  get awake(): number {
    let c = 0;
    for (let i = 0; i < this.n; i++) if (!this.asleep[i]) c++;
    return c;
  }

  private add(pan: Pan, x: number, y: number, z: number, vx: number, vy: number, vz: number): void {
    if (this.n === MOST_TRAY) return;
    const i = this.n++;
    this.pan[i] = pan;
    [this.x[i], this.y[i], this.z[i], this.vx[i], this.vy[i], this.vz[i]] = [x, y, z, vx, vy, vz];
    [this.sx[i], this.sy[i], this.sz[i], this.wx[i], this.wy[i], this.wz[i]] = [x, y, z, x, y, z];
    this.quiet[i] = this.asleep[i] = this.over[i] = this.falling[i] = 0;
  }
  private remove(i: number): void {
    this.wake(this.pan[i] as Pan, this.x[i], this.y[i], this.z[i]);
    const l = --this.n;
    if (i === l) return;
    for (const a of [this.x, this.y, this.z, this.vx, this.vy, this.vz, this.sx, this.sy, this.sz, this.wx, this.wy, this.wz, this.quiet, this.asleep, this.pan, this.over, this.falling]) a[i] = a[l];
  }
  /** a hole has opened, or a ball has come: those around it have to look again */
  private wake(pan: Pan, x: number, y: number, z: number): void {
    const r = (D + 1.6) ** 2;
    for (let i = 0; i < this.n; i++) {
      if (!this.asleep[i] || this.pan[i] !== pan) continue;
      if ((this.x[i] - x) ** 2 + (this.y[i] - y) ** 2 + (this.z[i] - z) ** 2 < r) this.asleep[i] = this.quiet[i] = 0;
    }
  }

  /** one ball through the mouth of a tray */
  drop(pan: Pan): void {
    this.queue.push({ at: this.time, pan, way: 'mouth' });
  }
  /** the launcher (or the key that empties the tray) takes the ball at the end of the groove */
  take(): void {
    this.wanted++;
  }
  /** a handful from the lower tray, poured into the upper within a second */
  scoop(count: number): void {
    const from = Array.from({ length: this.n }, (_, i) => i).filter((i) => this.pan[i]).sort((a, b) => this.y[b] - this.y[a]).slice(0, count);
    for (const i of from.sort((a, b) => b - a)) this.remove(i);
    for (let i = 0; i < count; i++) this.queue.push({ at: this.time + 0.25 + (0.7 * i) / count, pan: 0, way: 'hand' });
  }
  /** make the numbers what the engine says, out of sight where that can be: only after a reload and when the drain shuts */
  set(upper: number, lower: number): void {
    this.queue = [];
    this.wanted = this.counted = 0;
    for (const [pan, want] of [[0, upper], [1, lower]] as const) {
      let have = this.count(pan);
      for (let i = this.n - 1; i >= 0 && have > want; i--) if (this.pan[i] === pan) (this.remove(i), have--);
      // laid out in open layers, to fall together
      for (let k = 0; have < want && this.n < MOST_TRAY; k++) {
        const [cols, rows] = pan ? [28, 6] : [13, 5];
        const col = k % cols, row = Math.floor(k / cols) % rows, layer = Math.floor(k / cols / rows);
        const x = (pan ? BOWL.x0 + 24 : LEFT + 2) + col * 11.6 + (layer % 2) * 5, z = F.face + 11 + row * 11.6 + (layer % 2) * 4;
        if (pan ? this.outside(x, z) > 0 : z > trayWall(x) - BALL_R) continue;
        this.add(pan, x, (pan ? bowlFloor(x, z) : trayFloorAt(x, z)) + 6 + layer * 11.4, z, 0, 0, 0);
        have++;
      }
    }
  }
  /** the engine has counted one more through the drain: the next ball over the hole falls */
  drain(): void {
    this.counted++;
  }
  /** after a reload: let them settle before anyone sees them */
  settle(seconds = 4): void {
    for (let i = 0; i < seconds / TRAY_STEP && this.awake; i++) this.step();
  }

  advance(ms: number): void {
    this.owed += Math.min(0.1, ms / 1000);
    for (; this.owed >= TRAY_STEP; this.owed -= TRAY_STEP) this.step();
  }

  private outside(x: number, z: number): number {
    let most = -1e9;
    for (const s of SIDES) most = Math.max(most, s.d - s.nx * x - s.nz * z);
    return most;
  }

  step(): void {
    this.time += TRAY_STEP;
    while (this.queue.length && this.queue[0].at <= this.time) this.release(this.queue.shift()!);
    if (this.wanted) this.feed();
    if (!this.n) return;
    const { x, y, z, vx, vy, vz, sx, sy, sz, wx, wy, wz, asleep, quiet, pan } = this;
    const h = TRAY_STEP;
    for (let i = 0; i < this.n; i++) {
      if (asleep[i]) continue;
      vy[i] -= G * h;
      x[i] += vx[i] * h;
      y[i] += vy[i] * h;
      z[i] += vz[i] * h;
    }
    this.pressed.fill(0);
    this.index();
    // the load of a pile is handed down ball by ball: a few passes, the trays last
    for (let k = 0; k < PASSES; k++) {
      this.touchBalls();
      for (let i = 0; i < this.n; i++) if (!asleep[i]) pan[i] ? this.inBowl(i) : this.inTray(i);
    }
    for (let i = this.n - 1; i >= 0; i--) {
      if (asleep[i]) continue;
      if (pan[i] && y[i] < F.lower[0] - 8) {
        this.remove(i);
        continue;
      }
      if ((x[i] - wx[i]) ** 2 + (y[i] - wy[i]) ** 2 + (z[i] - wz[i]) ** 2 > STILL.wake ** 2) {
        this.wake(pan[i] as Pan, wx[i], wy[i], wz[i]);
        this.wake(pan[i] as Pan, x[i], y[i], z[i]);
        [wx[i], wy[i], wz[i]] = [x[i], y[i], z[i]];
      }
      if ((x[i] - sx[i]) ** 2 + (y[i] - sy[i]) ** 2 + (z[i] - sz[i]) ** 2 > STILL.travel ** 2) {
        [sx[i], sy[i], sz[i]] = [x[i], y[i], z[i]];
        quiet[i] = 0;
      } else if (!(this.open && pan[i]) && quiet[i] < 255 && ++quiet[i] >= STILL.steps && (!this.pressed[i] || quiet[i] > 250)) {
        asleep[i] = 1;
        vx[i] = vy[i] = vz[i] = 0;
      }
    }
  }

  private release({ pan, way }: { pan: Pan; way: 'mouth' | 'hand' }): void {
    const r = () => this.random() - 0.5;
    if (way === 'hand') {
      const x = -165 + r() * 90;
      const y = TRAY.top + 14 + r() * 8;
      this.add(0, x, y, Math.min(front(x, y) - 16, TRAY.back + 30 + r() * 34), r() * 60, -300, r() * 40);
      return;
    }
    const m = pan ? MOUTH.lower : MOUTH.upper;
    this.add(pan, m.x + r() * (m.w - D - 4), m.y + r() * (m.h - D - 4), F.face + 9, r() * 120, -60 + r() * 60, 330 + r() * 120);
  }

  /** the ball that lies at the end of the groove goes; if none does yet, the next one to get there */
  private feed(): void {
    let best = -1;
    for (let i = 0; i < this.n; i++) if (!this.pan[i] && this.x[i] > LEAD - 4 && (best < 0 || this.x[i] > this.x[best])) best = i;
    if (best < 0) return this.shake();
    this.stuck = 0;
    this.remove(best);
    this.wanted--;
  }

  /**
   * Two balls side by side wedge where the tray narrows. The blow of the launcher and the hand on the tray loosen them:
   * while the groove stays empty, those in the narrows are knocked about by a millimetre or two.
   */
  private shake(): void {
    if (++this.stuck % SHAKE.every) return;
    for (let i = 0; i < this.n; i++) {
      if (this.pan[i] || this.x[i] < NARROWS[0] || this.x[i] > NARROWS[1]) continue;
      this.asleep[i] = this.quiet[i] = 0;
      // those along the wall give way to those along the back
      const side = this.z[i] > TRAY.back + BALL_R + 2;
      this.vx[i] += SHAKE.speed * (side ? -this.random() : this.random());
      this.vz[i] += SHAKE.speed * (this.random() - 0.5);
      if (side) this.vy[i] += SHAKE.speed * this.random();
    }
  }

  private cell(i: number): number {
    const c = Math.max(1, Math.min(COLS - 2, Math.floor((this.x[i] - X0) / CELL)));
    const r = Math.max(1, Math.min(ROWS - 2, Math.floor((this.z[i] - Z0) / CELL)));
    return (this.pan[i] * ROWS + r) * COLS + c;
  }
  private index(): void {
    this.head.fill(-1);
    for (let i = 0; i < this.n; i++) {
      const c = this.cell(i);
      this.next[i] = this.head[c];
      this.head[c] = i;
    }
  }

  private touchBalls(): void {
    const { x, y, z, vx, vy, vz, asleep, head, next, over } = this;
    for (let i = 0; i < this.n; i++) {
      if (asleep[i]) continue;
      over[i] = 0;
      const c = this.cell(i);
      for (let dr = -COLS; dr <= COLS; dr += COLS) for (let dc = -1; dc <= 1; dc++) for (let j = head[c + dr + dc]; j >= 0; j = next[j]) {
        if (j === i) continue;
        const dx = x[i] - x[j], dy = y[i] - y[j], dz = z[i] - z[j];
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > (D + 0.3) ** 2 || d2 === 0) continue;
        if (dy < -4) over[i]++;
        // each pair of moving balls once
        if ((!asleep[j] && j < i) || d2 >= D * D) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d, nz = dz / d;
        if (D - d > STILL.deep) {
          // pressed into each other: neither lies still yet
          if (this.quiet[j] < 250) asleep[j] = 0;
          if (this.quiet[i] < 250) this.pressed[i] = this.pressed[j] = 1;
        }
        const ux = vx[i] - vx[j], uy = vy[i] - vy[j], uz = vz[i] - vz[j];
        const vn = ux * nx + uy * ny + uz * nz;
        // struck hard enough, one at rest moves too
        if (vn < -120) asleep[j] = this.quiet[j] = 0;
        const share = asleep[j] ? 1 : 0.5;
        const p = (D - d) * share;
        x[i] += nx * p;
        y[i] += ny * p;
        z[i] += nz * p;
        if (!asleep[j]) {
          x[j] -= nx * p;
          y[j] -= ny * p;
          z[j] -= nz * p;
        }
        if (vn < 0) {
          if (vn < -BOUNCE.rest) this.onHit?.({ pan: this.pan[i] as Pan, on: 'ball', speed: -vn, x: x[i], ago: this.owed });
          const q = -(1 + (vn < -BOUNCE.rest ? BOUNCE.ball : 0)) * vn * share;
          const ut = Math.sqrt(Math.max(0, ux * ux + uy * uy + uz * uz - vn * vn));
          const k = ut > 0 ? share * Math.min(1, (DRAG.ball * -vn) / ut) : 0;
          vx[i] += nx * q - (ux - vn * nx) * k;
          vy[i] += ny * q - (uy - vn * ny) * k;
          vz[i] += nz * q - (uz - vn * nz) * k;
          if (!asleep[j]) {
            vx[j] -= nx * q - (ux - vn * nx) * k;
            vy[j] -= ny * q - (uy - vn * ny) * k;
            vz[j] -= nz * q - (uz - vn * nz) * k;
          }
        }
      }
    }
  }

  /** part ball i from a surface with normal n and bounce it; `roll` for what it rolls on */
  private hit(i: number, nx: number, ny: number, nz: number, depth: number, roll: boolean): void {
    const { x, y, z, vx, vy, vz } = this;
    x[i] += nx * depth;
    y[i] += ny * depth;
    z[i] += nz * depth;
    const vn = vx[i] * nx + vy[i] * ny + vz[i] * nz;
    if (vn >= 0) return;
    if (vn < -BOUNCE.rest) this.onHit?.({ pan: this.pan[i] as Pan, on: 'pan', speed: -vn, x: x[i], ago: this.owed });
    const q = -(1 + (vn < -BOUNCE.rest ? BOUNCE.floor : 0)) * vn;
    const side = roll ? ROLL : 1;
    vx[i] += nx * q * side;
    vy[i] += ny * q;
    vz[i] += nz * q * side;
    if (!roll) return;
    const v = Math.sqrt(vx[i] * vx[i] + vz[i] * vz[i]);
    const k = v > 0 ? Math.max(0, 1 - (DRAG.floor * -vn) / v) : 0;
    vx[i] *= k;
    vz[i] *= k;
  }

  private inTray(i: number): void {
    const { x, y, z } = this;
    const px = x[i], pz = z[i];
    const depth = trayFloorAt(px, pz) + BALL_R - y[i];
    // the floor falls 5 in 100 to the right
    if (depth > 0) this.hit(i, 0.04994, 0.99875, 0, depth, true);
    if (z[i] < TRAY.back + BALL_R && y[i] < TRAY.top + 4) this.hit(i, 0, 0, 1, TRAY.back + BALL_R - z[i], false);
    if (x[i] < LEFT) this.hit(i, 1, 0, 0, LEFT - x[i], false);
    if (x[i] > LEAD) this.hit(i, -1, 0, 0, x[i] - LEAD, false);
    const slope = (trayWall(x[i] + 1) - trayWall(x[i] - 1)) / 2;
    const l = Math.sqrt(1 + slope * slope);
    const off = (z[i] - trayWall(x[i])) / l + BALL_R;
    if (off > 0) this.hit(i, slope / l, 0, -1 / l, off, false);
    // higher up the front of the unit leans back over them
    const lean = z[i] - front(x[i], y[i]) + 9;
    if (lean + BALL_R * 1.15 > 0) {
      const a = (front(x[i] + 1, y[i]) - front(x[i] - 1, y[i])) / 2;
      const m = Math.sqrt(1 + a * a + LEAN * LEAN);
      const over = lean / m + BALL_R;
      if (over > 0) this.hit(i, a / m, -LEAN / m, -1 / m, over, false);
    }
  }

  private inBowl(i: number): void {
    const { x, y, z } = this;
    const { drain } = BOWL;
    const dx = x[i] - drain.x, dz = z[i] - drain.z;
    const r = Math.sqrt(dx * dx + dz * dz) || 1e-6;
    const out = r - drain.r;
    if (out >= 0) {
      const depth = bowlFloor(x[i], z[i]) + BALL_R - y[i];
      if (depth > 0) this.hit(i, -0.045 * (dx / r), 0.99899, -0.045 * (dz / r), depth, true);
    } else {
      // over the hole: its edge, and the lid that closes it
      const up = y[i] - (F.lower[0] + 10);
      const q = Math.sqrt(out * out + up * up);
      if (q < BALL_R && q > 0) {
        if (up > 0) this.hit(i, ((out / q) * dx) / r, up / q, ((out / q) * dz) / r, BALL_R - q, false);
        else this.hit(i, -dx / r, 0, -dz / r, BALL_R + out, false);
      }
      const lid = F.lower[0] + 6 + BALL_R - y[i];
      if (lid > 0 && !this.falling[i]) {
        if (this.open && this.counted) {
          this.counted--;
          this.falling[i] = 1;
        } else this.hit(i, 0, 1, 0, lid, true);
      }
    }
    if (z[i] < F.face + 3 + BALL_R && y[i] < F.upper[0]) this.hit(i, 0, 0, 1, F.face + 3 + BALL_R - z[i], false);
    for (const s of SIDES) {
      const off = s.d - s.nx * x[i] - s.nz * z[i];
      if (off > 0) this.hit(i, s.nx, 0, s.nz, off, false);
    }
  }

  /** the lid opens or shuts: those over it move */
  slide(open: boolean): void {
    this.open = open;
    const off = (i: number) => Math.hypot(this.x[i] - BOWL.drain.x, this.z[i] - BOWL.drain.z);
    for (let i = 0; i < this.n; i++) if (this.pan[i] && off(i) < 40) this.asleep[i] = this.quiet[i] = 0;
    if (open || !this.counted) return;
    // what was still to fall slips through before it shuts
    const near = Array.from({ length: this.n }, (_, i) => i).filter((i) => this.pan[i] && !this.falling[i]).sort((a, b) => off(a) - off(b)).slice(0, this.counted);
    this.counted = 0;
    for (const i of near) this.falling[i] = 1;
  }

  /** for checks: how deep balls overlap, and how far any is out of its tray (mm) */
  faults(): { overlap: number; out: number } {
    let overlap = 0, out = 0;
    for (let i = 0; i < this.n; i++) {
      const [x, y, z] = [this.x[i], this.y[i], this.z[i]];
      out = Math.max(out, this.pan[i] ? Math.max(this.outside(x, z), this.falling[i] ? 0 : F.lower[0] + 6 + BALL_R - y) : Math.max(trayFloorAt(x, z) + BALL_R - y, z - trayWall(x) + BALL_R, LEFT - x, x - LEAD, z - front(x, y) + 9 + BALL_R * 1.05));
      for (let j = 0; j < i; j++) if (this.pan[i] === this.pan[j]) overlap = Math.max(overlap, D - Math.hypot(x - this.x[j], y - this.y[j], z - this.z[j]));
    }
    return { overlap, out };
  }
}
