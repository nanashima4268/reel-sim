/**
 * What the path-traced machine (tools/blender) has to share with the game: sizes, the ball field, the trays' surfaces.
 *   node tools/blender/data.ts            → out/blend/data.json
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { TUNING } from '../../src/engine/pachi/physics.ts';
import { FRAME } from '../../src/front/pachi/chassis.ts';
import { BOWL, bowlFloor, bowlPath, FOLD, front, LEAN, MOUTH, plane, TRAY, trayFloor, trayFloorAt, trayWall } from '../../src/front/pachi/deck-shape.ts';
import { p1Board } from '../../src/machines/p1-board.ts';

const range = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
const xs = range(TRAY.x0, TRAY.x1, 80);
const data = {
  frame: FRAME,
  board: p1Board(),
  gap: TUNING.gap,
  nail: { radius: TUNING.nailR, lift: TUNING.lift },
  deck: {
    fold: FOLD, lean: LEAN,
    /** z of the leaning front at (x, y) is a + b x + c y, on the left, in the middle and at the right */
    planes: ([-1, 0, 1] as const).map((s) => { const a = plane(s, 0, 0); return [a, plane(s, 1, 0) - a, plane(s, 0, 1) - a]; }),
    front: range(-250, 250, 50).map((x) => range(-420, -230, 19).map((y) => [x, y, front(x, y)])),
    tray: { ...TRAY, floor: xs.map((x) => [x, trayFloor(x)]), wall: xs.map((x) => [x, trayWall(x)]), groove: xs.map((x) => range(TRAY.back, trayWall(x) + 2, 6).map((z) => [x, trayFloorAt(x, z), z])) },
    bowl: { ...BOWL, path: bowlPath(), floor: range(BOWL.x0, BOWL.x1, 40).map((x) => range(FRAME.face, FRAME.face + 130, 14).map((z) => [x, bowlFloor(x, z), z])) },
    mouth: MOUTH,
  },
};
mkdirSync('out/blend', { recursive: true });
writeFileSync('out/blend/data.json', JSON.stringify(data));
