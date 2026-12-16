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

// docs/research/cabinet-art-look.md: lit columns of 40-50 mm fit between the windows and the edge of the print
test('machine #3 has room for a lit window on each side of the reels', () => {
  const c = ART_CHASSIS;
  expect(c.panelW).toBeGreaterThanOrEqual(385);
  for (const [x, y, w, h] of Object.values(c.notices!)) {
    expect(Math.abs(x) - w / 2).toBeGreaterThan(c.pitch + c.windowW / 2 + 5);
    expect(Math.abs(x) + w / 2).toBeLessThan(c.panelW / 2);
    expect(y + h / 2).toBeLessThan(c.panels.reel[1]);
    expect(y - h / 2).toBeGreaterThan(c.panels.reel[0]);
  }
});

// docs/decisions/0019-m2-cabinet-of-its-day.md: inside the range shared by the makers surveyed
test('machine #2 keeps the proportions of medalless AT machines, with the reels inside the screen', () => {
  const c = LCD_CHASSIS;
  const lcd = c.lcd!;
  const fromTop = (y: number) => c.top - y;
  const within = (value: number, low: number, high: number) => {
    expect(value).toBeGreaterThanOrEqual(low);
    expect(value).toBeLessThanOrEqual(high);
  };
  within(lcd.x1 - lcd.x0, 350, 368);
  within(lcd.y1 - lcd.y0, 275, 295);
  within(fromTop(lcd.y1), 98, 143);
  within(lcd.y1 - c.windowH / 2, 151, 177);
  expect(lcd.y0).toBeLessThan(-c.windowH / 2);
  expect(c.pitch + c.windowW / 2).toBeLessThan(lcd.x1);
  within(fromTop(0), 331, 337);
  within(2 * c.pitch + c.tapeWidth, 253, 271);
  within(c.windowH, 102, 110);
  within(c.windowH / ((2 * Math.PI * c.reelRadius) / 20), 3.2, 3.6);
  within(fromTop(-173 + c.console.lift), 471, 477);
  within(c.console.stops, 50.5, 52.5);
  within(fromTop(c.panels.lower[1]), 492, 534);
  within(c.panels.lower[1] - c.panels.lower[0], 133, 176);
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
