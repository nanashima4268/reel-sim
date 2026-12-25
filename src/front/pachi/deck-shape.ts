import { FRAME as F } from './chassis.ts';

/**
 * Where the surfaces of the trays lie, in the frame's millimetres. The front of the unit leans back and is folded at
 * x = +-FOLD: flat in the middle, falling away to both sides. The drawing (deck.ts) and the balls in the trays read the
 * same functions. How far it stands out, its lean, the groove and the drain: docs/research/pachinko-cabinet.md.
 */
export const FOLD = 70;
const EDGE = 250;
export const LEAN = 0.34;
const SLOPE = 66 / (EDGE - FOLD);
/** the plane the front would be in on one side: -1 left, 0 middle, 1 right */
export const plane = (side: -1 | 0 | 1, x: number, y: number) => F.face + 90 - side * SLOPE * (x - side * FOLD) + LEAN * (F.upper[1] - y);
export const sideOf = (x: number): -1 | 0 | 1 => (x < -FOLD ? -1 : x > FOLD ? 1 : 0);
export const front = (x: number, y: number) => plane(sideOf(x), x, y);
export const slopes = (side: -1 | 0 | 1) => [-side * SLOPE, -LEAN] as const;

/** the upper tray: from its left end to where the balls go in single file to the launcher */
export const TRAY = { x0: -238, x1: 84, back: F.face + 3, lane: 12.5, top: F.upper[1] - 4 };
export const trayFloor = (x: number) => F.upper[0] + 31 - 0.05 * (x + 147);
/** the floor under a ball at (x, z): a groove along the back guides the last one */
export const trayFloorAt = (x: number, z: number) => trayFloor(x) + 2.2 * Math.max(0, 1 - (6 * (trayWall(x) + 2 - z)) / (trayWall(x) + 2 - TRAY.back));
/** the mouth in its back the balls are paid through, and the lower tray's */
export const MOUTH = { upper: { x: -195, y: -262, w: 42, h: 25 }, lower: { x: -56, y: F.lower[0] + 39, w: 54, h: 28 } };
const WIDE = 140;
/** the wall that narrows the tray to a groove one ball wide */
export function trayWall(x: number) {
  const wide = front(x, trayFloor(x)) - 9;
  const t = Math.max(0, Math.min(1, (x + 76) / WIDE));
  return wide + (TRAY.back + TRAY.lane - wide) * t * t * (3 - 2 * t);
}

/** the lower tray: a bowl with a drain, open at the top and low in front */
export const BOWL = { x0: -244, x1: 132, lip: F.lower[1] - 37, drain: { x: -56, z: F.face + 62, r: 15.5 } };
export const bowlFloor = (x: number, z: number) => F.lower[0] + 10 + 0.045 * Math.max(0, Math.hypot(x - BOWL.drain.x, z - BOWL.drain.z) - BOWL.drain.r);
/** its outline from above, [x, z], from the door round to the door */
export const bowlPath = (): [number, number][] => {
  const z = (x: number) => front(x, F.lower[1]) + 5;
  return [[BOWL.x0, F.face - 1], [BOWL.x0, z(-232) - 14], [-232, z(-232)], [-FOLD, z(-FOLD)], [FOLD, z(FOLD)], [116, z(116)], [BOWL.x1, z(116) - 17], [BOWL.x1, F.face - 1]];
};
