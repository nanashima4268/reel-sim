import R from '@dimforge/rapier3d-compat';

// One physics unit = 10 mm. Keep the solver's tolerances small relative to a
// 1.6 mm edge. Coordinates are local to BASE.pan with +Z toward the player.
export const TRAY_LIMIT = 60;
export const STEP = 1 / 240;
export const ready = R.init();
const mass = 0.006;
// Tuned normal contact speed (10 mm/s per unit) for waking a settled disc.
const wakeSpeed = 30;
const radius = 1.25,
  thickness = 0.16;
const transverse = (mass * (3 * radius ** 2 + thickness ** 2)) / 12;
const inertia = { x: transverse, y: (mass * radius ** 2) / 2, z: transverse };
const zero = { x: 0, y: 0, z: 0 };

export class Hopper {
  readonly world = new R.World({ x: 0, y: -980.665, z: 0 });
  readonly coins: R.RigidBody[] = [];
  private queue: { at: number; id: number }[] = [];
  private time = 0;
  private last = 0;
  private remainder = 0;
  private active = false;
  private nextSample = 0;
  private checkSupport = false;
  private readonly still = new WeakMap<R.RigidBody, { ticks: number; p: R.Vector; q: R.Rotation }>();
  private readonly samples = new Map<R.RigidBody, { x: number; y: number; z: number; q: R.Rotation }>();
  constructor() {
    this.world.timestep = STEP;
    this.world.numSolverIterations = 6;
    this.world.numInternalPgsIterations = 2;
    const wall = (x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) => {
      this.world.createCollider(
        R.ColliderDesc.cuboid(w / 20, h / 20, d / 20)
          .setTranslation(x / 10, y / 10, z / 10)
          .setRotation({ x: 0, y: Math.sin(yaw / 2), z: 0, w: Math.cos(yaw / 2) })
          .setFriction(0.4)
          .setRestitution(0.18),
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

  private remove() {
    // Take from the surface. Removing the oldest disc pulls the bottom
    // out of the stack on every subsequent payout once the tray is full.
    let top = 0;
    for (let i = 1; i < this.coins.length; i++) {
      const c = this.coins[i];
      if (
        c.translation().y < 3.5 &&
        (this.coins[top].translation().y >= 3.5 || c.translation().y > this.coins[top].translation().y)
      )
        top = i;
    }
    const [coin] = this.coins.splice(top, 1);
    this.samples.delete(coin);
    this.world.removeRigidBody(coin);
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
    for (const coin of this.coins) {
      if (!coin.isFixed()) continue;
      const p = coin.translation();
      const q = coin.rotation();
      const cos = Math.min(1, Math.abs(1 - 2 * (q.x * q.x + q.z * q.z)));
      const bottom = p.y - 1.23 * Math.sqrt(1 - cos * cos) - 0.06 * cos - 0.02;
      if (bottom <= 1.48) continue;
      const supported = this.coins.some((other) => {
        if (other === coin) return false;
        const below = other.translation();
        if (below.y >= p.y || Math.hypot(below.x - p.x, below.z - p.z) > 2.54) return false;
        return !!coin.collider(0).contactCollider(other.collider(0), 0.03);
      });
      if (!supported) this.release(coin);
    }
  }

  private impacts() {
    for (const moving of this.coins) {
      if (!moving.isDynamic() || moving.isSleeping()) continue;
      const v = moving.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);

      const p = moving.translation();
      const omega = moving.angvel();
      const reach = (speed + radius * Math.hypot(omega.x, omega.y, omega.z)) * STEP;
      if (reach < wakeSpeed * STEP) continue;
      for (const rest of this.coins) {
        if (!rest.isFixed()) continue;
        const q = rest.translation();
        if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 2.52 + reach) continue;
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

  private emit(id: number, restoring = false) {
    if (this.coins.length === TRAY_LIMIT) this.remove();
    const i = this.coins.length;
    const angle = id * 2.399963;
    const body = R.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(0.08);
    if (restoring) {
      // Restore only the count. Give the solver a non-intersecting initial
      // arrangement so a reload never replays hours of previous drops.
      const col = (i * 7) % 10;
      const row = i % 20 >= 10 ? 1 : 0;
      body.setTranslation(
        -10.2 + ((col + 4) % 10) * 2.76,
        1.55 + Math.floor(i / 20) * 0.21,
        5.7 + row * 3 + Math.sin(angle) * 0.19,
      );
    } else {
      const tilt = 0.12 * Math.sin(angle + 0.25);
      body
        .setRotation({ x: Math.sin(tilt), y: 0, z: 0, w: Math.cos(tilt) })
        .setTranslation(2.3 * Math.sin(angle), 4.7, 4.52)
        .setLinvel(51 * Math.sin(angle + 0.4), -5, 26 + 6 * Math.cos(angle))
        .setAngvel({ x: 6 * Math.cos(angle), y: 19 * Math.sin(angle), z: 9 * Math.sin(angle + 1) });
    }
    const coin = this.world.createRigidBody(body);
    this.world.createCollider(
      R.ColliderDesc.roundCylinder(0.06, 1.23, 0.02)
        .setMassProperties(mass, zero, inertia, { ...zero, w: 1 })
        .setFriction(0.32)
        .setRestitution(0.24),
      coin,
    );
    this.coins.push(coin);
  }

  sync(total: number, paid: number, now: number, interval: number, delay: number) {
    if (!this.active) {
      this.last = now;
      this.remainder = 0;
      this.nextSample = this.time;
    }
    if (!paid) {
      this.queue.length = 0;
      const count = Math.min(total, TRAY_LIMIT);
      while (this.coins.length > count) this.remove();
      while (this.coins.length < count) this.emit(this.coins.length, true);
    } else {
      let at = Math.max(this.time + delay, (this.queue.at(-1)?.at ?? -Infinity) + interval);
      for (let i = total - paid; i < total; i++, at += interval) this.queue.push({ at, id: i });
    }

    this.active = true;
  }

  get fraction() {
    return this.remainder / STEP;
  }

  advance(now: number, beforeLastStep?: () => void) {
    if (!this.active) return false;
    this.remainder += Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    while (this.remainder >= STEP) {
      while (this.queue.length && this.queue[0].at <= this.time) this.emit(this.queue.shift()!.id);
      if (this.checkSupport) this.releaseUnsupported();
      this.impacts();
      if (this.remainder < STEP * 2) beforeLastStep?.();
      this.world.step();
      for (const coin of this.coins) {
        if (!coin.isDynamic() || coin.isSleeping()) continue;
        // Resist rotation only while touching another surface.
        let touching = false;
        const shape = coin.collider(0);
        this.world.contactPairsWith(shape, (other) => {
          this.world.contactPair(shape, other, (m) => {
            if (m.numSolverContacts()) touching = true;
          });
        });
        coin.setAngularDamping(touching ? 8 : 0.08);
        // Suppress solver chatter only after sustained low-speed contact.
        // Allow small vertical corrections but bound net slide and rim travel.
        const v = coin.linvel(),
          w = coin.angvel();
        const slow = touching && Math.abs(v.y) < 5 && Math.hypot(v.x, v.z) + radius * Math.hypot(w.x, w.y, w.z) < 12;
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
            0.07
        ) {
          this.still.set(coin, { ticks: 1, p, q });
        } else if (++start.ticks >= 8) {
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
            if (center + rim < 0.15) {
              this.lock(coin);
              continue;
            }
            if (center + rim > 0.32) quiet = false;
          } else quiet = false;
          this.samples.set(coin, { x: p.x, y: p.y, z: p.z, q });
        }
        if (quiet) this.coins.forEach((c) => this.lock(c));
        this.releaseUnsupported();
      }
      this.time += STEP * 1000;
      this.remainder -= STEP;
    }
    if (!this.queue.length && this.coins.every((c) => c.isFixed())) this.active = false;
    return true;
  }
}
