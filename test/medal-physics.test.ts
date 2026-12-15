import { expect, test } from 'vitest';
import { Hopper, ready, STEP } from '../src/front/hopper.ts';
import { blank } from '../src/front/mint.ts';

test('both raised rims fit the 25 mm by 1.6 mm disc', () => {
  const g = blank();
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  expect(max.x - min.x).toBeCloseTo(25);
  expect(max.z - min.z).toBeCloseTo(25);
  expect(max.y - min.y).toBeCloseTo(1.6);
  g.dispose();
});

test('free flight follows gravity independently of display refresh', async () => {
  await ready;
  function drop(hz: number) {
    const h = new Hopper();
    try {
      h.sync(1, 1, 0, 90, 0);
      for (let frame = 1; frame <= hz / 20; frame++) h.advance((frame * 1000) / hz);
      h.advance(51);
      const coin = h.coins[0];
      const t = 12 * STEP;
      expect(coin.mass()).toBeCloseTo(0.006, 6);
      expect(coin.linvel().y).toBeCloseTo(-5 - 980.665 * t, 2);
      expect(Math.abs(coin.translation().y - (4.7 - 5 * t - (980.665 * t * t) / 2))).toBeLessThan(0.11);
      return [coin.translation(), coin.rotation()];
    } finally {
      h.world.free();
    }
  }
  expect(drop(60)).toEqual(drop(120));
});
