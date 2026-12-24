import * as T from 'three';
import { expect, test } from 'vitest';
import { EXIT, EXIT_Y, Hopper, ready, STEP } from '../src/front/hopper.ts';
import { ART_CHASSIS, CROWN_CHASSIS } from '../src/front/chassis.ts';
import { frame, HALF, LIP_SPEED, MACHINE_H, SLIDE_MS, sliding, toTray } from '../src/front/lender-chute.ts';
import { blank, MASS, MEDAL } from '../src/front/mint.ts';

test('both raised rims fit the 25 mm by 1.6 mm disc', () => {
  const g = blank();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  expect(max.x - min.x).toBeCloseTo(25);
  expect(max.z - min.z).toBeCloseTo(25);
  expect(max.y - min.y).toBeCloseTo(1.6);
  // in its own steel (7.7 g/cm³) and with the relief filling three tenths of the field, it weighs what it is said to
  const p = g.attributes.position, i = g.index!;
  const [a, b, c] = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
  let volume = 0.3 * 2 * Math.PI * MEDAL.basin ** 2 * (MEDAL.rim - MEDAL.field);
  for (let k = 0; k < i.count; k += 3) volume += a.fromBufferAttribute(p, i.getX(k)).dot(b.fromBufferAttribute(p, i.getX(k + 1)).cross(c.fromBufferAttribute(p, i.getX(k + 2)))) / 6;
  expect((Math.abs(volume) * 7.7) / 1000).toBeCloseTo(MASS, 0);
  expect(Math.abs((Math.abs(volume) * 7.7) / 1000 - MASS)).toBeLessThan(0.2);
  g.dispose();
});

test('free flight follows gravity independently of display refresh', async () => {
  await ready;
  function drop(hz: number) {
    const h = new Hopper();
    try {
      h.sync(1, 1, 0, 90, 0);
      // the upright disc meets the tray after about 40 ms: look at it after 25 ms
      for (let frame = 1; frame <= hz / 40; frame++) h.advance((frame * 1000) / hz);
      h.advance(26);
      const coin = h.coins[0];
      const t = Math.round(0.025 / STEP) * STEP; // the steps run in 25 ms
      expect(coin.mass()).toBeCloseTo(MASS / 1000, 6);
      expect(coin.linvel().y).toBeCloseTo(EXIT.vy - 980.665 * t, 2);
      expect(Math.abs(coin.translation().y - (EXIT_Y + EXIT.vy * t - (980.665 * t * t) / 2))).toBeLessThan(0.11);
      return [coin.translation(), coin.rotation()];
    } finally {
      h.world.free();
    }
  }
  expect(drop(60)).toEqual(drop(120));
});

// 120 Hz, six seconds. Sum the smaller leg of vertical reversals under
// 0.25 mm during contact, both at the centre and at the local +X rim.
test('contact chatter remains below the previous 96/73 mm baseline', async () => {
  await ready;
  const h = new Hopper();
  try {
    h.sync(45, 45, 0, 90, 0);
    const history = new Map<Hopper['coins'][number], { y: number[]; dy: number[] }>();
    const reversal = [0, 0];
    for (let frame = 1; frame <= 720; frame++) {
      h.advance((frame * 1000) / 120);
      for (const coin of h.coins) {
        const p = coin.translation(),
          q = coin.rotation();
        const y = [10 * p.y, 10 * p.y + 25 * (q.x * q.y + q.w * q.z)];
        const old = history.get(coin);
        const dy = y.map((v, i) => (old ? v - old.y[i] : 0));
        if (old && !coin.isFixed() && coin.angularDamping() > 1) {
          for (let i = 0; i < 2; i++) {
            const a = old.dy[i],
              b = dy[i];
            if (a * b < 0 && Math.max(Math.abs(a), Math.abs(b)) < 0.25) reversal[i] += Math.min(Math.abs(a), Math.abs(b));
          }
        }
        history.set(coin, { y, dy });
      }
    }
    expect(h.coins).toHaveLength(45);
    expect(h.coins.every((c) => c.isFixed())).toBe(true);
    expect(reversal[0]).toBeLessThan(80);
    expect(reversal[1]).toBeLessThan(50);
  } finally {
    h.world.free();
  }
});

test('single payout rings on actual tray impact, never in free flight', async () => {
  await ready;
  const h = new Hopper();
  try {
    const hits: boolean[] = [];
    h.onHit = ({ on }) => hits.push(on === 'medal');
    h.sync(1, 1, 0, 90, 0);
    h.advance(25);
    expect(hits).toEqual([]);
    h.advance(160);
    // an upright medal strikes the tray on its edge, then again as it falls flat (docs/research/medals.md)
    expect(hits.length).toBeGreaterThanOrEqual(1);
    expect(hits.length).toBeLessThanOrEqual(12); // and rattles down
    expect(hits.every((metal) => !metal)).toBe(true);
  } finally {
    h.world.free();
  }
});

test('restored pile is silent, yields a scoop at capacity and rings on metal', async () => {
  await ready;
  const h = new Hopper();
  try {
    const hits: boolean[] = [], scoops: number[] = [];
    h.onHit = ({ on }) => hits.push(on === 'medal');
    h.onCollect = (coins) => scoops.push(coins.length);
    // a full restored pile is still after about 3.1 s at 480 Hz (2.0 s at 240 Hz)
    h.sync(139, 0, 0, 90, 0);
    for (let t = 10; t <= 4000; t += 10) h.advance(t);
    expect(hits).toEqual([]);
    expect(h.coins.every((c) => c.isFixed())).toBe(true);
    h.sync(140, 1, 4000, 90, 0);
    for (let t = 4010; t <= 7000; t += 10) h.advance(t);
    expect(scoops).toEqual([96]);
    expect(hits).toContain(true);
    expect(h.coins).toHaveLength(44);
    expect(h.coins.every((c) => c.isFixed())).toBe(true);
    h.sync(150, 10, 7000, 90, 900);
    h.sync(0, 0, 7010, 90, 0);
    for (let t = 7020; t <= 9100; t += 10) h.advance(t);
    expect(h.coins).toHaveLength(0);
  } finally {
    h.world.free();
  }
});

test('medals from the lending unit all land and stay in the tray', async () => {
  await ready;
  const h = new Hopper();
  try {
    h.sync(100, 50, 0, 100, 0, true);
    h.sync(150, 50, 0, 100, 0, true); // a second press on top of the first
    for (let t = 16; t < 14000; t += 16) h.advance(t);
    expect(h.coins.length).toBe(100);
    for (const c of h.coins) {
      const { x, y, z } = c.translation();
      expect(Math.abs(x)).toBeLessThan(19.5);
      expect(y).toBeGreaterThan(1.2);
      expect(y).toBeLessThan(7);
      expect(z).toBeGreaterThan(2);
      expect(z).toBeLessThan(12);
    }
  } finally {
    h.world.free();
  }
}, 20_000); // 14 s of a hundred medals: near 5 s on a slow machine

test('a medal slides down the chute without a jump, between its walls, and enters the tray where it left', async () => {
  await ready;
  for (const c of [CROWN_CHASSIS, ART_CHASSIS]) expect(c.top - c.bottom).toBe(MACHINE_H);
  const p = new T.Vector3(), before = new T.Vector3(), q = new T.Quaternion();
  for (let id = 0; id < 12; id++) {
    sliding(id, 0, before, q);
    for (let ms = 1; ms <= SLIDE_MS; ms++) {
      const { at, side } = sliding(id, ms, p, q);
      expect(p.distanceTo(before)).toBeLessThan(2.5); // at most about 1.1 m/s, and its chatter
      expect(Math.abs(p.clone().sub(at).dot(side))).toBeLessThan(HALF - 12.5);
      before.copy(p);
    }
  }
  const h = new Hopper();
  try {
    h.sync(1, 1, 0, 100, SLIDE_MS, true);
    h.advance(100);
    expect(h.sliding()).toHaveLength(1);
    expect(h.coins).toHaveLength(0);
    let now = 100;
    while (!h.coins.length) h.advance((now += 1));
    expect(h.sliding()).toHaveLength(0);
    sliding(0, SLIDE_MS, p, q);
    toTray(p);
    const c = h.coins[0].translation();
    expect(Math.hypot(c.x * 10 - p.x, c.y * 10 - p.y, c.z * 10 - p.z)).toBeLessThan(5); // a few steps on at the most
    expect(frame(1).along.y).toBeLessThan(0);
    expect(LIP_SPEED).toBeGreaterThan(500);
  } finally {
    h.world.free();
  }
});

test('medals put into the machine while others are still being lent do not stop those', async () => {
  await ready;
  const h = new Hopper();
  try {
    h.sync(50, 50, 0, 100, SLIDE_MS, true);
    for (let t = 16; t < 2000; t += 16) h.advance(t);
    const landed = h.coins.length;
    expect(landed).toBeGreaterThan(10);
    h.sync(47, 0, 2000, 100, 0);
    expect(h.coins).toHaveLength(landed - 3);
    for (let t = 2000; t < 9000; t += 16) h.advance(t);
    expect(h.coins).toHaveLength(47);
  } finally {
    h.world.free();
  }
}, 20_000);
