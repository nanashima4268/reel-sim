import R from '@dimforge/rapier3d-compat';

// One physics unit = 10 mm. Keep the solver's tolerances small relative to a
// 1.6 mm edge. Coordinates are local to BASE.pan with +Z toward the player.
export const TRAY_LIMIT = 60;
export const STEP = 1 / 240;
export const ready = R.init();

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
  private readonly samples = new Map<R.RigidBody, { x: number; y: number; z: number; q: R.Rotation }>();
  constructor() {
    this.world.timestep = STEP;
    this.world.numSolverIterations = 6;
    const wall = (x: number, y: number, z: number, w: number, h: number, d: number) => {
      this.world.createCollider(
        R.ColliderDesc.cuboid(w / 20, h / 20, d / 20)
          .setTranslation(x / 10, y / 10, z / 10)
          .setFriction(0.4)
          .setRestitution(0.18),
      );
    };
    wall(0, 7, 71, 398, 14, 104); // rib crests
    wall(0, 33, 15, 380, 66, 34);
    wall(-130, 23, 68, 6, 24, 78);
    for (const s of [-1, 1]) wall(s * 193, 21, 64, 17, 38, 85);
    wall(0, 23, 118, 390, 36, 16);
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
      if (bottom <= 1.43) continue;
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
      if (speed < 5) continue;
      const p = moving.translation();
      const reach = speed * STEP;
      for (const rest of this.coins) {
        if (!rest.isFixed()) continue;
        const q = rest.translation();
        if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 2.52 + reach) continue;
        const hit = moving.collider(0).contactCollider(rest.collider(0), reach);
        if (!hit) continue;
        const n = hit.normal1;
        const approach = n.x * v.x + n.y * v.y + n.z * v.z;
        if (approach > 5 && hit.distance <= approach * STEP) this.release(rest);
      }
    }
  }

  private emit(id: number, restoring = false) {
    if (this.coins.length === TRAY_LIMIT) this.remove();
    const i = this.coins.length;
    const angle = id * 2.399963;
    const body = R.RigidBodyDesc.dynamic().setCcdEnabled(true).setAngularDamping(1.6);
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
      body
        .setTranslation(2.3 * Math.sin(angle), 4.7, 4.52)
        .setLinvel(51 * Math.sin(angle + 0.4), -5, 26 + 6 * Math.cos(angle))
        .setAngvel({ x: 6 * Math.cos(angle), y: 19 * Math.sin(angle), z: 9 * Math.sin(angle + 1) });
    }
    const coin = this.world.createRigidBody(body);
    this.world.createCollider(
      R.ColliderDesc.roundCylinder(0.06, 1.23, 0.02).setMass(0.006).setFriction(0.32).setRestitution(0.24),
      coin,
    );
    this.coins.push(coin);
  }

  sync(total: number, paid: number, now: number, interval: number, delay: number) {
    if (!this.active) this.last = now;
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

  advance(now: number) {
    if (!this.active) return false;
    this.remainder += Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    while (this.remainder >= STEP) {
      while (this.queue.length && this.queue[0].at <= this.time) this.emit(this.queue.shift()!.id);
      if (this.checkSupport) this.releaseUnsupported();
      this.impacts();
      this.world.step();
      // Resting stacks can keep waking each other through tiny contact
      // corrections. Sample displacement and rotation over a quarter second.
      if (this.time >= this.nextSample) {
        this.nextSample = this.time + 250;
        let quiet = this.queue.length === 0;
        for (const coin of this.coins) {
          if (coin.isFixed()) continue;
          const p = coin.translation(),
            q = coin.rotation();
          const old = this.samples.get(coin);
          if (
            old &&
            Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z) < 0.06 &&
            Math.abs(q.x * old.q.x + q.y * old.q.y + q.z * old.q.z + q.w * old.q.w) > 0.999
          ) {
            this.lock(coin);
            continue;
          }
          if (
            !old ||
            Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z) > 0.23 ||
            Math.abs(q.x * old.q.x + q.y * old.q.y + q.z * old.q.z + q.w * old.q.w) < 0.99
          )
            quiet = false;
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
