import { expect, test } from 'vitest';
import { ART_CHASSIS, type Chassis, CROWN_CHASSIS, LCD_CHASSIS } from '../src/front/chassis.ts';

const all: [string, Chassis][] = [['crown', CROWN_CHASSIS], ['lcd', LCD_CHASSIS], ['art', ART_CHASSIS]];

test.each(all)('%s: the box is 810 high and the drums fit in front of its back', (_, c) => {
  expect(c.top - c.bottom).toBe(810);
  // the drum axis sits 6 mm plus one radius behind the front face
  const drumBack = -(2 * c.reelRadius + 6);
  expect(c.backing[0] + c.backing[1] / 2).toBeLessThanOrEqual(drumBack);
  expect(c.rear).toBeLessThan(c.backing[0]);
});

test.each(all)('%s: parts stay inside the box and in order from the top', (_, c) => {
  const { panels: p } = c;
  const order = [c.top, p.top[1], ...(p.pay ? [p.pay[1], p.pay[0]] : []), p.reel[1], p.reel[0], p.lower[1], p.lower[0], c.bottom];
  expect([...order].sort((a, b) => b - a)).toEqual(order);
  const heights = c.stations.map(([y]) => y);
  expect([...heights].sort((a, b) => a - b)).toEqual(heights);
  expect(2 * c.pitch + c.windowW).toBeLessThan(c.panelW);
  expect(c.tapeWidth).toBeLessThan(c.windowW);
});

// docs/decisions/0016-m3-cabinet-of-its-day.md, distances from the top edge, within the survey's reading error
test('machine #3 keeps the layout of ART machines of 2009-2010', () => {
  const c = ART_CHASSIS;
  const fromTop = (y: number) => c.top - y;
  const near = (value: number, target: number) => expect(Math.abs(value - target)).toBeLessThanOrEqual(5);
  near(fromTop(0), 301);
  near(fromTop(-173 + c.console.lift), 452);
  near(fromTop(c.panels.lower[1]), 500);
  near(fromTop(c.panels.lower[0]), 660);
  near(fromTop(c.lcd!.y1), 35);
  near(c.lcd!.x1 - c.lcd!.x0, 210);
  near(c.lcd!.y1 - c.lcd!.y0, 155);
  near(2 * c.pitch + c.windowW, 275);
});

// docs/decisions/0017-m1-cabinet-of-its-day.md: inside the range shared by the makers surveyed
test('machine #1 keeps the proportions of today\'s bonus machines', () => {
  const c = CROWN_CHASSIS;
  const fromTop = (y: number) => c.top - y;
  const within = (value: number, low: number, high: number) => {
    expect(value).toBeGreaterThanOrEqual(low);
    expect(value).toBeLessThanOrEqual(high);
  };
  within(fromTop(0), 331, 337);
  within(fromTop(-173 + c.console.lift), 469, 475);
  within(fromTop(c.panels.lower[1]), 500, 535);
  within(c.panels.lower[1] - c.panels.lower[0], 155, 173);
  within(c.panelW, 375, 409);
  within(2 * c.pitch + c.tapeWidth, 257, 271);
  within(c.windowH, 105, 110);
  within(c.console.stops, 51, 53);
});
