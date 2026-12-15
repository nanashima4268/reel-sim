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
    const coin = this.coins.shift()!;
    this.samples.delete(coin);
    this.world.removeRigidBody(coin);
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
    this.samples.clear();
    this.active = true;
  }

  advance(now: number) {
    if (!this.active) return false;
    this.remainder += Math.min(0.1, Math.max(0, now - this.last) / 1000);
    this.last = now;
    while (this.remainder >= STEP) {
      while (this.queue.length && this.queue[0].at <= this.time) this.emit(this.queue.shift()!.id);
      this.world.step();
      // Resting stacks can keep waking each other through tiny contact
      // corrections. Sample displacement and rotation over a quarter second.
      if (this.time >= this.nextSample) {
        this.nextSample = this.time + 250;
        let quiet = this.queue.length === 0;
        for (const coin of this.coins) {
          const p = coin.translation(),
            q = coin.rotation();
          const old = this.samples.get(coin);
          if (
            old &&
            Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z) < 0.06 &&
            Math.abs(q.x * old.q.x + q.y * old.q.y + q.z * old.q.z + q.w * old.q.w) > 0.999
          )
            coin.sleep();
          if (
            !old ||
            Math.hypot(p.x - old.x, p.y - old.y, p.z - old.z) > 0.23 ||
            Math.abs(q.x * old.q.x + q.y * old.q.y + q.z * old.q.z + q.w * old.q.w) < 0.99
          )
            quiet = false;
          this.samples.set(coin, { x: p.x, y: p.y, z: p.z, q });
        }
        if (quiet) this.coins.forEach((c) => c.sleep());
      }
      this.time += STEP * 1000;
      this.remainder -= STEP;
    }
    if (!this.queue.length && this.coins.every((c) => c.isSleeping())) this.active = false;
    return true;
  }
}
