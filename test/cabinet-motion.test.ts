import { expect, test } from 'vitest';
import { PerspectiveCamera } from 'three';
import { Hopper, ready, TRAY_LIMIT } from '../src/front/hopper.ts';
import { ViewControl } from '../src/front/view-control.ts';

test('hopper waits for credit sounds, then feeds falling, spinning rigid bodies at the medal cadence', async () => {
  await ready;
  const h = new Hopper();
  try {
    h.sync(3, 3, 0, 90, 90);
    h.advance(80);
    expect(h.coins).toHaveLength(0);
    h.advance(110);
    expect(h.coins).toHaveLength(1);
    const first = h.coins[0];
    expect(first.linvel().y).toBeLessThan(-5);
    expect(first.angvel().x).toBeGreaterThan(0);
    h.advance(200);
    expect(h.coins).toHaveLength(2);
    for (let t = 210; t <= 1900; t += 10) h.advance(t);
    expect(h.coins).toHaveLength(3);
    for (const c of h.coins) {
      const p = c.translation();
      expect(p.y).toBeGreaterThan(1.39);
      expect(p.y).toBeLessThan(3.5);
      expect(p.z).toBeLessThan(11);
      expect(p.z).toBeGreaterThan(3.2);
    }
    h.sync(0, 0, 1900, 90, 0);
    expect(h.coins).toHaveLength(0);
    h.sync(500, 0, 1920, 90, 0);
    expect(h.coins).toHaveLength(TRAY_LIMIT);
  } finally {
    h.world.free();
  }
});

test('view controls clamp travel and return to the exact original projection', () => {
  const camera = new PerspectiveCamera(28, 1, 10, 8000);
  const view = new ViewControl();
  view.aim(camera, -50, 1000, 800, -386);
  const start = camera.matrixWorld.clone();
  expect(camera.position.y).toBeCloseTo(70);
  view.command('tray');
  view.orbit(-2000, 2000);
  view.move(1e6, -1e6);
  view.scale(100);
  view.aim(camera, -366, 1000, 800, -386);
  expect(view.x).toBe(235);
  expect(view.y).toBe(-20);
  expect(camera.zoom).toBe(5);
  view.command('reset');
  view.aim(camera, -50, 1000, 800, -386);
  expect(camera.matrixWorld.equals(start)).toBe(true);
  expect(camera.zoom).toBe(1);
  expect(view.tray).toBe(false);
});

test('an extra payout moves the impact area but leaves the rest of a settled pile still', async () => {
  await ready;
  const h = new Hopper();
  try {
    h.sync(45, 45, 0, 90, 0);
    for (let t = 0; t <= 10000; t += 10) h.advance(t);
    const start = h.coins.map((c) => c.translation());
    const moved = new Set<number>();
    h.sync(46, 1, 10000, 90, 0);
    for (let t = 10010; t <= 11000; t += 10) {
      h.advance(t);
      start.forEach((p, i) => {
        const q = h.coins[i].translation();
        if (Math.hypot(p.x - q.x, p.y - q.y, p.z - q.z) > 0.005) moved.add(i);
      });
    }
    expect(h.coins).toHaveLength(46);
    expect(moved.size).toBeGreaterThan(0);
    expect(moved.size).toBeLessThan(20);
  } finally {
    h.world.free();
  }
});

test('the spring return settles from absolute input time, even after skipped frames', async () => {
  const { capHeight, leverAngle } = await import('../src/front/actuators.ts');
  expect([0, 24, 64, 126, 60000].map((t) => capHeight(t))).toEqual([5, 2, 2, 5, 5]);
  expect(capHeight(12)).toBeCloseTo(3.5);
  expect(capHeight(94)).toBeGreaterThan(3.5);
  expect([0, 54, 164, 60000].map((t) => leverAngle(t))).toEqual([0, 0.21, 0, 0]);
  expect(leverAngle(109)).toBeLessThan(0);
  for (let t = 0; t < 240; t++) {
    expect(capHeight(t)).toBeGreaterThanOrEqual(2);
    expect(capHeight(t)).toBeLessThanOrEqual(5);
    expect(Math.abs(leverAngle(t))).toBeLessThanOrEqual(0.21);
  }
  // held down: the cap and the lever stay down until let go, then return the same way
  expect(capHeight(5000, Infinity)).toBe(2);
  expect(leverAngle(5000, Infinity)).toBe(0.21);
  expect(capHeight(1000 + 62, 1000)).toBe(5);
  expect(capHeight(1000 + 31, 1000)).toBeCloseTo(capHeight(64 + 31));
  expect(leverAngle(1000 + 55, 1000)).toBeCloseTo(leverAngle(54 + 55));
});
