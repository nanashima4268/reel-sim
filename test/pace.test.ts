import { expect, test } from 'vitest';
import { Pace, STEPS } from '../src/front/pace.ts';

function player(exact = false) {
  const pace = new Pace(STEPS.length, exact);
  let t = 1000;
  return { pace, spin(gap: (i: number) => number, games = 1) {
    for (let g = 0; g < games; g++) {
      pace.lever();
      for (let i = 0; i < 120; i++) pace.frame((t += gap(i)), true);
    }
    return pace.lever();
  } };
}
const fast = () => 8.3;
const mixed = (i: number) => (i % 2 ? 16.7 : 8.3);

test.each([false, true])('a steady display keeps the full picture, whatever its rate', (exact) => {
  expect(player(exact).spin(fast, 50)).toBe(0);
  expect(player(exact).spin(() => 16.7, 50)).toBe(0);
});
test('one slow spin is forgiven, lasting trouble goes down step by step', () => {
  const p = player();
  p.spin(fast, 3);
  expect(p.spin(mixed)).toBe(0);
  expect(p.spin(fast)).toBe(0);
  p.spin(mixed, 2);
  expect(p.pace.step).toBe(1);
  p.spin(mixed, 30);
  expect(p.pace.step).toBe(STEPS.length - 1);
});
test('the picture comes back after smooth play, later each time that fails', () => {
  const p = player();
  p.spin(fast, 3);
  p.spin(mixed, 2);
  expect(p.spin(fast, 21)).toBe(0);
  p.spin(mixed, 2);
  expect(p.pace.step).toBe(1);
  expect(p.spin(fast, 21)).toBe(1);
  expect(p.spin(fast, 20)).toBe(0);
});
test('time away from the page is not slow drawing', () => {
  const p = player();
  p.spin(fast, 3);
  expect(p.spin((i) => (i % 5 ? 8.3 : 5000), 5)).toBe(0);
});
test('a phone that is hot from the start is not taken for a 60 Hz screen', () => {
  const p = player();
  p.pace.display([8, 9, 8, 17, 8, 8, 9, 8, 8, 17, 8, 9]);
  p.spin(() => 16.7);
  expect(p.pace.step).toBe(1);
  const slow = player();
  slow.pace.display(Array(12).fill(16.7));
  expect(slow.spin(() => 16.7, 10)).toBe(0);
});
test('gaps an iPhone tells unevenly are not late frames', () => {
  // recorded on an iPhone 17 that kept up with its 120 Hz: whole ms, a long one followed by a short one
  const gaps = [8, 9, 8, 7, 10, 6, 8, 9, 11, 5, 9, 8, 8, 9, 7, 10, 7, 8, 9, 8, 12, 4, 8, 9];
  const p = player(true);
  p.pace.display([8, 9, 7, 8, 9, 8, 8, 9, 7, 9, 8, 8]);
  expect(p.pace.interval).toBeCloseTo(8.2, 0);
  expect(p.spin((i) => gaps[i % gaps.length], 30)).toBe(0);
  // while shaders are built
  p.pace.display([2, 9, 8, 8, 148, 1, 1, 15, 2, 52, 2, 4]);
  expect(p.pace.interval).toBeCloseTo(8.2, 0);
  // and its real trouble still is
  p.spin(mixed, 2);
  expect(p.pace.step).toBe(1);
});
