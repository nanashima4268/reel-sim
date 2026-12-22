import R from '@dimforge/rapier3d-compat';

import * as T from 'three';
import { LIP_SPEED, SLIDE_MS, sliding, toTray } from './lender-chute.ts';
import { SCOOP, TRAY_LIMIT } from './medal-balance.ts';
import { MASS, SPREAD } from './mint.ts';

// One physics unit = 10 mm. Keep the solver's tolerances small relative to a
// 1.6 mm edge. Coordinates are local to BASE.pan with +Z toward the player.
export { TRAY_LIMIT } from './medal-balance.ts';
// 480 Hz: at 240 Hz a resting pile sank into itself by about g·dt²/erp (0.28 mm) a layer, up to 2 mm deep (Issue #62)
export const STEP = 1 / 480;
export const ready = R.init();
const mass = MASS / 1000;
// Tuned normal contact speed (10 mm/s per unit) for waking a settled disc.
const wakeSpeed = 30;
const radius = 1.25,
  thickness = 0.16;
const transverse = (SPREAD * mass * (3 * radius ** 2 + thickness ** 2)) / 12;
const inertia = { x: transverse, y: (SPREAD * mass * radius ** 2) / 2, z: transverse };
const zero = { x: 0, y: 0, z: 0 };
/** exit pose and speed (units of 10 mm, rad), fitted to filmed payouts; tools/medal-motion.ts may override them */
/** contact solver passes per step */
export const SOLVER = { iterations: 6, pgs: 2 };
/** early settling: sustained slow contact (units of 10 mm) for `ticks` steps (16 steps = 33 ms) */
export const SETTLE = { vy: 5, speed: 12, travel: 0.07, ticks: 16 };
/** height of an upright disc's centre at the outlet: its top clears the hood (57 mm) */
export const EXIT_Y = 4.4;
export const EXIT = { lean: 0.4, yaw: 0.25, x: 2.3, vx: 51, vy: -5, vz: 26, vzVar: 6, spin: 6 };
/** contact of a medal (with the tray and other medals) and of the tray's walls: fitted, not measured */
export const CONTACT = { friction: 0.32, restitution: 0.1, wallFriction: 0.4, wallRestitution: 0.08, rolling: 20 };

// Scatter discs within the inner rails, starting a new layer when the
// current one fills. A local seed keeps this independent of game RNG.
function scatter() {
  let seed = 147;
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const slots: R.Vector[] = [];
  let layer = 0, start = 0;
  while (slots.length < TRAY_LIMIT) {
    const before = slots.length;
    for (let trial = 0; trial < 80; trial++) {
      const x = -11.25 + random() * 26.5;
      const z = 4.6 + random() * (Math.abs(x) > 12 ? 4.35 : 4.6);
      if (slots.slice(start).some((p) => (p.x - x) ** 2 + (p.z - z) ** 2 < 2.52 ** 2)) continue;
      slots.push({ x, y: 1.55 + layer * 0.18, z });
      break;
    }
    if (slots.length - start >= 16 || slots.length === before) {
      layer++;
      start = slots.length;
    }
  }
  return slots;
}
const restoreSlots = scatter();

export class Hopper {
  readonly world = new R.World({ x: 0, y: -980.665, z: 0 });
  readonly coins: R.RigidBody[] = [];
  private queue: { at: number; id: number; lent: boolean }[] = [];
  private time = 0;
  private last = 0;
  private remainder = 0;
  private active = false;
  private nextSample = 0;
  private checkSupport = false;
  private readonly still = new WeakMap<R.RigidBody, { ticks: number; p: R.Vector; q: R.Rotation }>();
  private readonly samples = new Map<R.RigidBody, { x: number; y: number; z: number; q: R.Rotation }>();
  private readonly live = new WeakSet<R.RigidBody>();
  private readonly velocity = new WeakMap<R.RigidBody, R.Vector>();
  private lastHit = -Infinity;
  onHit?: (metal: boolean, impulse: number) => void;
  onCollect?: (removed: R.RigidBody[]) => void;

  constructor() {
    this.world.timestep = STEP;
    this.world.numSolverIterations = SOLVER.iterations;
    this.world.numInternalPgsIterations = SOLVER.pgs;
    const wall = (x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) => {
      this.world.createCollider(
        R.ColliderDesc.cuboid(w / 20, h / 20, d / 20)
          .setTranslation(x / 10, y / 10, z / 10)
          .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
          .setFriction(CONTACT.wallFriction)
          .setRestitution(CONTACT.wallRestitution),
      );
    };
    // A 25 mm disc spans at least three ribs. The common tangent plane
    // avoids a separate noisy contact manifold for every 3 mm ridge.
    wall(0, 7.25, 71, 398, 14.5, 104);
    wall(0, 33, 15, 380, 66, 34);
    wall(-130, 23, 68, 6, 24, 78);
    for (const s of [-1, 1]) wall(s * 193, 21, 64, 17, 38, 85);
    // Chords follow the quadratic inner face of BASE.rim, including the returns.
    const rail = (x: number, z: number, x1: number, z1: number) => {
      const yaw = -Math.atan2(z1 - z, x1 - x);
      wall(
        (x + x1) / 2 + 6 * Math.sin(yaw),
        24,
        (z + z1) / 2 + 6 * Math.cos(yaw),
        Math.hypot(x1 - x, z1 - z) + 1,
        30,
        12,
        yaw,
      );
    };
    for (let i = 0; i < 12; i++) {
      const x = ((i - 6) * 146) / 6,
        x1 = ((i - 5) * 146) / 6;
      rail(x, 109.5 - 5 * (x / 146) ** 2, x1, 109.5 - 5 * (x1 / 146) ** 2);
    }
    for (let i = 0; i < 5; i++) {
      const u = i / 5,
        v = (i + 1) / 5;
      const x = 146 + 38.5 * u * (2 - u),
        z = 104.5 - 33 * u * u;
      const x1 = 146 + 38.5 * v * (2 - v),
        z1 = 104.5 - 33 * v * v;
      rail(x, z, x1, z1);
      rail(-x1, z1, -x, z);
    }
    // Outlet jambs and hood leave the centre clear.
    for (const s of [-1, 1]) wall(s * 47, 47, 37, 6, 30, 10);
    wall(0, 60, 44, 100, 6, 25);
  }

  private remove(count: number) {
    // Lift the surface in one pass, leaving the foundation supported.
    const ranked = this.coins.map((coin) => ({ coin, y: coin.translation().y }));
    ranked.sort((a, b) => b.y - a.y);
    const removed = new Set(ranked.slice(0, count).map(({ coin }) => coin));
    this.onCollect?.([...removed]);
    for (let i = this.coins.length - 1; i >= 0; i--) {
      const coin = this.coins[i];
      if (!removed.has(coin)) continue;
      this.coins.splice(i, 1);
      this.samples.delete(coin);
      this.world.removeRigidBody(coin);
    }
    this.checkSupport = true;
  }

  // Sleeping bodies in a touching pile form one island in Rapier. Make
  // settled discs static so tiny solver corrections cannot wake the island.
  private lock(coin: R.RigidBody) {
    if (!coin.isDynamic()) return;
    coin.sleep();
    coin.setBodyType(R.RigidBodyType.Fixed, false);
    this.samples.delete(coin);
  }

  /** slow in this step by the early-settling test (a jittering disc counts as slow, a struck one does not) */
  private slowNow(coin: R.RigidBody) {
    return (this.still.get(coin)?.ticks ?? 0) >= 1;
  }

  private release(coin: R.RigidBody) {
    coin.setBodyType(R.RigidBodyType.Dynamic, true);
    coin.wakeUp();
    this.still.delete(coin);
    this.checkSupport = true;
    this.samples.delete(coin);
  }

  // A neighbour may slide away from underneath a resting disc. Only
  // unpin it if it no longer touches the floor or another supporting disc.
  private releaseUnsupported() {
    this.checkSupport = false;
    const centers = this.coins.map((c) => c.translation());
    for (const coin of this.coins) {
      if (!coin.isFixed()) continue;
      const p = coin.translation();
      const q = coin.rotation();
      const cos = Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)));
      const bottom = p.y - 1.23 * Math.sqrt(1 - cos * cos) - 0.06 * cos - 0.02;
      if (bottom <= 1.48) continue;
      const supported = this.coins.some((other, i) => {
        if (other === coin) return false;
        const below = centers[i];
        if (below.y >= p.y || (below.x - p.x) ** 2 + (below.z - p.z) ** 2 > 2.54 ** 2) return false;
        return !!coin.collider(0).contactCollider(other.collider(0), 0.03);
      });
      if (!supported) this.release(coin);
    }
  }

  private impacts() {
    // Snapshot once per step instead of crossing the WASM boundary for
    // every moving/resting pair. A released body is no longer a target.
    const fixed = this.coins.filter((c) => c.isFixed()).map((coin) => ({ coin, p: coin.translation() }));
    for (const moving of this.coins) {
      if (!moving.isDynamic() || moving.isSleeping()) continue;
      const v = moving.linvel();
      if (this.onHit && this.live.has(moving)) this.velocity.set(moving, v);
      const speed = Math.hypot(v.x, v.y, v.z);

      const p = moving.translation();
      const omega = moving.angvel();
      const reach = (speed + radius * Math.hypot(omega.x, omega.y, omega.z)) * STEP;
      if (reach < wakeSpeed * STEP) continue;
      for (const { coin: rest, p: q } of fixed) {
        if ((p.x - q.x) ** 2 + (p.y - q.y) ** 2 + (p.z - q.z) ** 2 > (2.52 + reach) ** 2 || !rest.isFixed()) continue;
        const hit = moving.collider(0).contactCollider(rest.collider(0), reach);
        if (!hit) continue;
        const n = hit.normal1;
        // Include the rim velocity from the coin's spin (v + omega cross r).
        const dx = hit.point1.x - p.x,
          dy = hit.point1.y - p.y,
          dz = hit.point1.z - p.z;
        const approach =
          n.x * (v.x + omega.y * dz - omega.z * dy) +
          n.y * (v.y + omega.z * dx - omega.x * dz) +
          n.z * (v.z + omega.x * dy - omega.y * dx);
        if (approach > wakeSpeed && hit.distance <= approach * STEP) this.release(rest);
      }
    }
  }

  private emit(id: number, restoring = false, lent = false) {
    if (!restoring && this.coins.length >= TRAY_LIMIT - 1) this.remove(SCOOP);
    const i = this.coins.length;
    const angle = id * 2.399963;
    const body = R.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(0.08);
    if (restoring) {
      // Restore only the count. Give the solver a non-intersecting initial
      // arrangement so a reload never replays hours of previous drops.
      const { x, y, z } = restoreSlots[i];
      body.setRotation({ x: 0, y: Math.sin(angle), z: 0, w: Math.cos(angle) });
      body.setTranslation(x, y, z);
    } else if (lent) {
      // over the lip of the lending unit's chute, as it slid there, its front edge dipping first
      const p = new T.Vector3(), q = new T.Quaternion();
      const { along, side } = sliding(id, SLIDE_MS, p, q);
      toTray(p).divideScalar(10);
      const v = LIP_SPEED * (0.92 + 0.08 * Math.sin(angle * 2.1)) / 10;
      body
        .setRotation({ x: q.x, y: q.y, z: q.z, w: q.w })
        .setTranslation(p.x, p.y, p.z)
        .setLinvel(along.x * v, along.y * v, along.z * v)
        .setAngvel({ x: -5 * side.x, y: 3 * Math.sin(angle), z: -5 * side.z });
    } else {
      // Real payouts (docs/research/medals.md): the disc leaves the outlet upright, its face to the player, and drops
      // almost straight down, a little forward and up to about 20 degrees aside; it lands on its edge and falls over.
      const E = EXIT;
      const tilt = Math.PI / 2 + E.lean * Math.sin(angle + 0.25);
      const yaw = E.yaw * Math.sin(angle * 1.7);
      body
        .setRotation({ x: Math.sin(tilt / 2) * Math.cos(yaw / 2), y: Math.cos(tilt / 2) * Math.sin(yaw / 2), z: -Math.sin(tilt / 2) * Math.sin(yaw / 2), w: Math.cos(tilt / 2) * Math.cos(yaw / 2) })
        .setTranslation(E.x * Math.sin(angle), EXIT_Y, 4.52)
        .setLinvel(E.vx * Math.sin(angle + 0.4), E.vy, E.vz + E.vzVar * Math.cos(angle))
        .setAngvel({ x: E.spin * Math.cos(angle), y: 0, z: E.spin * 0.5 * Math.sin(angle + 1) });
    }
    const coin = this.world.createRigidBody(body);
    coin.userData = id; // which medal it is: its own look goes with it
    this.world.createCollider(
      R.ColliderDesc.roundCylinder(0.06, 1.23, 0.02)
        .setMassProperties(mass, zero, inertia, { ...zero, w: 1 })
        .setFriction(CONTACT.friction)
        .setRestitution(CONTACT.restitution),
      coin,
    );
    if (!restoring) this.live.add(coin);
    this.coins.push(coin);
  }

  sync(total: number, paid: number, now: number, interval: number, delay: number, lent = false) {
    if (!this.active) {
      this.last = now;
      this.remainder = 0;
      this.nextSample = this.time;
    }
    if (!paid) {
      // medals still on their way from the lending unit go on falling, unless more than those are already gone
      this.queue = this.queue.filter((q) => q.lent).slice(0, Math.max(0, total));
      const count = Math.min(total - this.queue.length, TRAY_LIMIT);
      if (this.coins.length > count) this.remove(this.coins.length - count);
      while (this.coins.length < count) this.emit(this.coins.length, true);
    } else {
      let at = Math.max(this.time + delay, (this.queue.at(-1)?.at ?? -Infinity) + interval);
      for (let i = total - paid; i < total; i++, at += interval) this.queue.push({ at, id: i, lent });
    }

    this.active = true;
  }

  /** Drop a few coins into a throwaway tray: the first real drop must not wait for the physics code to be compiled. */
  static rehearse() {
    const tray = new Hopper();
    tray.sync(6, 6, 0, 20, 0);
    for (let t = 0; t < 500; t += 16) tray.advance(t);
    tray.world.free();
  }

  get moving() {
    return this.active;
  }

  get fraction() {
    return Math.min(1, this.remainder / STEP);
  }

  /** the medals in the lending unit's chute, and how many ms each has slid */
  sliding() {
    const now = this.time + this.remainder * 1000;
    const list: { id: number; ms: number }[] = [];
    for (const { at, id, lent } of this.queue) {
      if (!lent) continue;
      const ms = now - (at - SLIDE_MS);
      if (ms <= 0) break;
      list.push({ id, ms });
    }
    return list;
  }

  advance(now: number, beforeLastStep?: () => void, budgetMs = Infinity) {
    if (!this.active) return false;
    this.remainder += Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    const limited = Number.isFinite(budgetMs);
    const start = limited ? performance.now() : 0;
    this.remainder = Math.min(this.remainder, 0.1);
    while (this.remainder >= STEP) {
      while (this.queue.length && this.queue[0].at <= this.time) {
        const { id, lent } = this.queue.shift()!;
        this.emit(id, false, lent);
      }
      if (this.checkSupport) this.releaseUnsupported();
      this.impacts();
      if (this.remainder < STEP * 2) beforeLastStep?.();
      this.world.step();
      for (const coin of this.coins) {
        if (!coin.isDynamic() || coin.isSleeping()) continue;
        if (coin.translation().y < -20) {
          // now and then one hops off a high pile and over the rim; it is picked up and put back
          coin.setTranslation({ x: 0, y: 7, z: 7 }, true);
          coin.setLinvel(zero, true);
          coin.setAngvel(zero, true);
        }
        // Resist rotation only while touching another surface.
        let touching = false;
        let impulse = 0;
        let metal = false;
        const shape = coin.collider(0);
        this.world.contactPairsWith(shape, (other) => {
          this.world.contactPair(shape, other, (m) => {
            if (m.numSolverContacts()) touching = true;
            if (!this.onHit || !this.live.has(coin) || this.time - this.lastHit < 32) return;
            let sum = 0;
            for (let i = 0; i < m.numContacts(); i++) sum += m.contactImpulse(i);
            if (sum > impulse || (!impulse && m.numSolverContacts())) {
              impulse = sum;
              metal = other.parent() !== null;
            }
          });
        });
        // CCD can resolve the first strike before the final manifold is
        // sampled. Estimate its net impulse from the change in momentum.
        const before = this.velocity.get(coin);
        const v = coin.linvel();
        if (before && touching && this.time - this.lastHit >= 32) {
          impulse = Math.max(impulse, mass * Math.hypot(v.x - before.x, v.y - before.y + 980.665 * STEP, v.z - before.z));
        }
        // kg·(10 mm)/s to N·s. Ignore resting loads and solver chatter.
        if (impulse > 15 * mass) {
          this.lastHit = this.time;
          this.onHit?.(metal, impulse / 100);
        }
        coin.setAngularDamping(touching ? CONTACT.rolling : 0.08);
        // Suppress solver chatter only after sustained low-speed contact.
        // Allow small vertical corrections but bound net slide and rim travel.
        const w = coin.angvel();
        const slow = touching && Math.abs(v.y) < SETTLE.vy && Math.hypot(v.x, v.z) + radius * Math.hypot(w.x, w.y, w.z) < SETTLE.speed;
        if (!slow) {
          this.still.delete(coin);
          continue;
        }
        const p = coin.translation(),
          q = coin.rotation();
        const start = this.still.get(coin);
        if (
          !start ||
          Math.hypot(p.x - start.p.x, p.y - start.p.y, p.z - start.p.z) +
            2 * radius * Math.hypot(q.x - start.q.x, q.y - start.q.y, q.z - start.q.z, q.w - start.q.w) >
            SETTLE.travel
        ) {
          this.still.set(coin, { ticks: 1, p, q });
        } else if (++start.ticks >= SETTLE.ticks) {
          this.lock(coin);
          this.checkSupport = true;
        }
      }
      // Resting stacks can keep waking each other through tiny contact
      // corrections. Sample displacement and rotation over 150 ms.
      if (this.time >= this.nextSample) {
        this.nextSample = this.time + 150;
        let quiet = this.queue.length === 0;
        for (const coin of this.coins) {
          if (coin.isFixed()) continue;
          const p = coin.translation(),
            q = coin.rotation();
          const old = this.samples.get(coin);
          if (old) {
            const center = Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z);
            const dot = Math.min(1, Math.abs(q.x * old.q.x + q.y * old.q.y + q.z * old.q.z + q.w * old.q.w));
            const rim = 2 * radius * Math.sqrt(1 - dot * dot);
            // Bound the travel of a point on the edge, including rotation.
            // and slow at this moment: a disc struck since the last sample has hardly moved yet
            if (center + rim < 0.15 && this.slowNow(coin)) {
              this.lock(coin);
              continue;
            }
            if (center + rim > 0.32) quiet = false;
          } else quiet = false;
          this.samples.set(coin, { x: p.x, y: p.y, z: p.z, q });
        }
        if (quiet) this.coins.forEach((c) => this.slowNow(c) && this.lock(c));
        this.releaseUnsupported();
      }
      this.time += STEP * 1000;
      this.remainder -= STEP;
      if (limited && performance.now() - start >= budgetMs) break;
    }
    if (!this.queue.length && this.coins.every((c) => c.isFixed())) this.active = false;
    return true;
  }
}
