import { expect, test } from 'vitest';
import { ART_CHASSIS, type Chassis, LCD_CHASSIS, PANEL_CHASSIS } from '../src/front/chassis.ts';
import { DIM } from '../src/front/scene.ts';

const all: [string, Chassis][] = [['panel', PANEL_CHASSIS], ['lcd', LCD_CHASSIS], ['art', ART_CHASSIS]];

test.each(all)('%s: the box is 810 high and the drums fit in front of its back', (_, c) => {
  expect(c.top - c.bottom).toBe(810);
  // the drum axis sits 6 mm plus one radius behind the front face
  const drumBack = -(2 * DIM.reelRadius + 6);
  expect(c.backing[0] + c.backing[1] / 2).toBeLessThanOrEqual(drumBack);
  expect(c.rear).toBeLessThan(c.backing[0]);
});

test.each(all)('%s: parts stay inside the box and in order from the top', (_, c) => {
  const { panels: p } = c;
  const order = [c.top, p.top[1], ...(p.pay ? [p.pay[1], p.pay[0]] : []), p.reel[1], p.reel[0], p.lower[1], p.lower[0], c.bottom];
  expect([...order].sort((a, b) => b - a)).toEqual(order);
  const heights = c.stations.map(([y]) => y);
  expect([...heights].sort((a, b) => a - b)).toEqual(heights);
  expect(2 * c.pitch + c.windowW).toBeLessThan(340);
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
