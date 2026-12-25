import { describe, expect, it } from 'vitest';
import { BALL_R, type Board, STEP, TUNING, World } from '../src/engine/pachi/physics.ts';
import { Rng } from '../src/engine/rng.ts';

const empty: Board = { nails: [], walls: [], rails: [], mouths: [], wheels: [], muzzle: { x: 0, y: 0, dx: 0, dy: 1 }, entry: { x: -999, y: -999 }, foul: -999 };
const G = 9806.65;
const energy = (b: World['balls'][number], lean = TUNING.lean) =>
  0.5 * (b.vx * b.vx + b.vy * b.vy + b.vz * b.vz) + 0.2 * BALL_R * BALL_R * (b.wx * b.wx + b.wy * b.wy + b.wz * b.wz) + G * (b.y + lean * b.z);
/** a box with a lattice of nails: balls bounce about in it until they settle on the floor */
const lattice: Board = {
  ...empty,
  nails: Array.from({ length: 60 }, (_, i) => ({ x: -90 + (i % 10) * 20 + (Math.floor(i / 10) % 2) * 10, y: -60 + Math.floor(i / 10) * 20 })),
  walls: [
    { x0: -110, y0: 200, x1: -110, y1: -120 },
    { x0: 110, y0: 200, x1: 110, y1: -120 },
    { x0: -110, y0: -100, x1: 0, y1: -120 },
    { x0: 0, y0: -120, x1: 110, y1: -100 },
  ],
};
const drop = (seed: number, n: number, h = STEP) => {
  const rng = new Rng(seed);
  const w = new World(lattice, TUNING, h);
  for (let i = 0; i < n; i++) {
    const b = w.add(-90 + (180 * i) / n, 100 + (i % 3) * 20, 7 + rng.int(6));
    b.vx = rng.int(400) - 200;
  }
  return w;
};

describe('pachinko balls', () => {
  it('falls as gravity says', () => {
    const w = new World(empty);
    const b = w.add(0, 100, 9);
    for (let i = 0; i < 200; i++) w.step();
    expect(b.y).toBeCloseTo(100 - 0.5 * G * 0.01, 0);
    expect(b.vy).toBeCloseTo(-G * 0.1, 3);
  });

  it('bounces off a nail by the measured share, and less when fast', () => {
    const back = (height: number) => {
      const w = new World({ ...empty, nails: [{ x: 0, y: 0 }] }, { ...TUNING, lift: 0, lean: 0 });
      w.add(0, height);
      let hit = 0;
      w.listener = { touch: (_, what, speed) => what === 'nail' && !hit && (hit = speed) };
      while (!hit) w.step();
      return w.balls[0].vy / hit;
    };
    expect(back(12)).toBeCloseTo(0.87, 2);
    expect(back(100)).toBeCloseTo(0.87 * (500 / 1354) ** 0.25, 2);
  });

  it('strikes a nail the same way however fine the steps are', () => {
    const off = (h: number) => {
      const w = new World({ ...empty, nails: [{ x: 0, y: 0 }] }, { ...TUNING, lift: 0, lean: 0 }, h);
      const b = w.add(3, 40);
      b.vx = -120;
      while (b.y > -20 && b.age < 0.13) w.step();
      return b;
    };
    const fine = off(STEP / 16);
    const now = off(STEP);
    expect(Math.abs(now.vx - fine.vx)).toBeLessThan(15);
    expect(Math.abs(now.y - fine.y)).toBeLessThan(1.5);
  });

  it('keeps a ball near the glass off the shaft by the width of the head', () => {
    const w = new World({ ...empty, nails: [{ x: 0, y: 0 }] }, { ...TUNING, lift: 0, lean: 0 });
    w.add(0, 20, TUNING.gap - BALL_R);
    let hit = 0;
    w.listener = { touch: (b, what) => what === 'nail' && !hit && (hit = b.y) };
    while (!hit) w.step();
    const dz = TUNING.headZ - (TUNING.gap - BALL_R);
    expect(hit).toBeCloseTo(Math.sqrt((BALL_R + TUNING.headR) ** 2 - dz * dz), 1);
  });

  it('strikes a leaning nail where it stands at that depth', () => {
    const [tx, z] = [0.1, 12];
    const w = new World({ ...empty, nails: [{ x: 0, y: 0, tx, ty: 0 }] }, { ...TUNING, lean: 0, headR: 0 });
    // straight above the shaft at this depth: thrown neither left nor right, but a ball above the foot is
    const over = w.add(tx * z, 20, z);
    while (over.vy <= 0) w.step();
    expect(Math.abs(over.vx)).toBeLessThan(5);
    w.balls = [];
    const beside = w.add(0, 20, z);
    while (beside.vy <= 0) w.step();
    expect(beside.vx).toBeLessThan(-100);
  });

  it('turns a ball near the glass aside at the windmill, and lets one near the board pass behind its disc', () => {
    const board = { ...empty, wheels: [{ x: 0, y: 0, r: 14.5, back: 12.6, front: 15.4, hub: 6, tip: 7.6, vanes: 6 }] };
    for (const z of [BALL_R, 9, TUNING.gap - BALL_R]) {
      const w = new World(board, { ...TUNING, lean: 0 });
      const b = w.add(3, 40, z);
      let near = 99;
      while (b.y > -40 && b.age < 2) {
        w.step();
        const d = Math.sqrt(b.x * b.x + b.y * b.y);
        near = Math.min(near, d);
        // behind the disc a ball does not stick through it
        if (d < 14) expect(b.z + BALL_R).toBeLessThan(12.6 + 0.5);
      }
      expect(b.age).toBeLessThan(2);
      if (z === BALL_R) expect(near).toBeLessThan(14);
      if (z > 13) expect(near).toBeGreaterThan(19);
    }
  });

  it('never gains energy from the nails, the walls and the glass', () => {
    const w = drop(1, 1);
    const b = w.balls[0];
    // the parting of an overlap lifts a ball by a hair, so allow 0.2 mm of height a step
    let last = energy(b);
    for (let i = 0; i < 8000; i++) {
      w.step();
      const e = energy(b);
      expect(e - last).toBeLessThan(0.2 * G);
      last = e;
    }
  });

  it('gives the same end for the same start', () => {
    const run = () => {
      const w = drop(5, 12);
      for (let i = 0; i < 6000; i++) w.step();
      return w.balls.map((b) => [b.x, b.y, b.z, b.vx, b.wz]);
    };
    expect(run()).toEqual(run());
  });

  it('lets nothing through', () => {
    for (let seed = 0; seed < 6; seed++) {
      const w = drop(seed, 12);
      for (let i = 0; i < 6000; i++) w.step();
      for (const b of w.balls) {
        expect(Math.abs(b.x)).toBeLessThan(110);
        expect(b.y).toBeGreaterThan(-120);
        expect(b.z).toBeGreaterThan(BALL_R - 0.5);
        expect(b.z).toBeLessThan(TUNING.gap - BALL_R + 0.5);
      }
    }
  });
});
