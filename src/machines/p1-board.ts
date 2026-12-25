/**
 * The board of pachinko machine #1: rails, nails, wheels, mouths. mm, x right, y up, the middle of
 * the field at (0, 0). Only + - * / and Math.sqrt, so every device builds the same board (physics.ts).
 * The layout is our own; only sizes common to machines come from docs/research/pachinko-board.md.
 */
import type { Board, Mouth, Nail, Wall, Wheel } from '../engine/pachi/physics.ts';

/** what the nail hammer sets. Gaps are the clear space between two shafts, as a gauge plate measures them. */
export interface Nails {
  /** over the start mouth */
  heso: number;
  /** the pair of columns over the windmill, and how far they stand right of the default */
  yori: number;
  yoriX: number;
  /** how high the warp's inlet is */
  warp: number;
  /** how wide the break in the road is */
  spill: number;
  /** over the two side mouths at the left, and over the one at the right */
  side: number;
  sideR: number;
  /** between the end of the steps from the rail and x = -160 */
  feed: number;
  /** where the right-hand side mouth stands */
  rightX: number;
}
export const NAILS: Nails = { heso: 12, yori: 11.25, yoriX: 0, warp: 19.5, spill: 13, side: 11.3, sideR: 14, feed: 13, rightX: 26 };

const SHAFT = 1.9;
const OUT = 213;
const IN = 199.5;
/** half the field's extra height: the two rail centres are at y = +-HIGH */
const HIGH = 14;

/** a chain of nails, or of walls, through the given points */
const chain = (points: [number, number][], extra: Partial<Wall> = {}): Wall[] =>
  points.slice(1).map(([x1, y1], i) => ({ x0: points[i][0], y0: points[i][1], x1, y1, ...extra }));
function row(x0: number, y0: number, x1: number, y1: number, n: number): Nail[] {
  return Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), y: y0 + ((y1 - y0) * i) / (n - 1) }));
}
/** two nails `gap` apart */
const pair = (x: number, y: number, gap: number): Nail[] => [{ x: x - (gap + SHAFT) / 2, y }, { x: x + (gap + SHAFT) / 2, y }];
/** a row like the road's, `dx` and `dy` from nail to nail; none stands quite on the line (mm) */
const OFF = [0, 0.08, -0.05, 0.1, 0, -0.1, 0.05, -0.08];
const road = (x: number, y: number, n: number, dx = 4.75, dy = 2.42): Nail[] =>
  Array.from({ length: n }, (_, i) => ({ x: x + dx * i, y: y - dy * i + OFF[i % OFF.length] }));
/** single nails down the strip at the left, one side and the other by turns */
const FIELD: [number, number][] = [
  [-136.8, 133.5], [-148.5, 126.9], [-147.8, 113.3], [-159.6, 106.7], [-160, 93.4],
  [-152.6, 80.5], [-173, 84], [-166, 71], [-155, 62], [-179.5, 60], [-167, 54],
];
/** a cup under a mouth */
const cup = (x: number, y: number, half: number, deep: number): Wall[] =>
  chain([[x - half - 0.75, y], [x - half + 1, y - deep], [x + half - 1, y - deep], [x + half + 0.75, y]]);

export function p1Board(set: Nails = NAILS): Board {
  const nails: Nail[] = [];
  const walls: Wall[] = [];
  const mouths: Mouth[] = [];
  const wheels: Wheel[] = [];

  // straight parts of the rails, and the bottom right edge down to the out hole
  walls.push(...chain([[-OUT, -HIGH], [-OUT, HIGH]], { rail: true }), ...chain([[-IN, -HIGH], [-IN, HIGH]], { rail: true }), ...chain([[OUT, HIGH], [OUT, -HIGH]], { rail: true }));
  walls.push(...chain([[204, -75], [0.8 * IN, -HIGH - 0.6 * IN]]));
  // the flap at the inner rail's end, and the rubber that stops a full shot at the right
  walls.push({ x0: -159.6, y0: 133.7, x1: -170.4, y1: 141.8, flap: true });
  walls.push(...chain([[212, 40], [196, 58], [203, 84]], { soft: true }));

  // the middle structure: outer edge, with the warp's inlet in its left side
  walls.push(...chain([[-150, 62], [-150, 84], [-118, 138], [-64, 164], [0, 172], [64, 164], [118, 138], [150, 84], [150, -22], [128, -32], [46, -53]]));
  walls.push(...chain([[-150, 40], [-150, 2], [-128, -32], [-46, -53]]));
  // the warp: a tube down the inside of the left edge to the stage
  walls.push(...chain([[-150, 62], [-134, 56], [-134, 8], [-116, -20]]));
  // the stage: a shallow bowl; balls roll to and fro and drop through the groove in its middle or beside it
  walls.push(...chain([[-128, -32], [-90, -42], [-46, -49]]), ...chain([[-29, -51.5], [-8.5, -52.5]]));
  walls.push(...chain([[8.5, -52.5], [29, -51.5]]), ...chain([[46, -49], [90, -42], [128, -32], [134, -10]]));

  // A ball rests on two nails d apart unless their line is steeper than asin(d / 12.9): 24.3 degrees at 5.3 mm, 21 at
  // 4.6. Rows are only a little steeper, as on real boards, so that a slow ball lingers on them; every other gap lets a
  // ball (11 mm) through.
  // where the shot lands: a crown of nails at the left shoulder
  nails.push(...row(-118, 160, -98, 172, 5), ...row(-82, 178, -62, 190, 5));
  // the field that balls come down through
  for (const [x, y] of FIELD) nails.push({ x, y });
  // the funnel over the windmill: a slope from the rail, one from under the warp's inlet, and the two columns between them
  nails.push(...row(-193.2, 47, -182, 29.5, 5), ...row(-152, 62 - set.warp, -165.8, 30, 5));
  for (let i = 0; i < 4; i++) nails.push(...pair(-174 + set.yoriX + i * 0.8, 23 - i * 6, set.yori));
  wheels.push({ x: -172, y: -22, r: 14.5, hub: 3, vanes: 6 });
  // the road to the start mouth, with a break, and the single nails before and behind the mouth
  nails.push(...road(-153.8, -44.6, 11), ...road(-106.3 + set.spill + SHAFT, -73.8, 12, 5, 2.56));
  nails.push({ x: -22, y: -105.4 }, { x: 23, y: -106.7 });
  // the start mouth
  nails.push(...pair(0, -103, set.heso));
  walls.push(...cup(0, -112, 9, 16));
  mouths.push({ id: 'heso', x0: -9, x1: 9, y: -114 });
  // steps that throw balls falling along the rail towards the side mouths
  const end = -153 - (set.side + SHAFT) / 2 - set.feed - SHAFT;
  nails.push(...row(-190, -62, end, -62 - (end + 190) * 0.5, 4));
  nails.push(...road(-170, -88, 5));
  // side mouths: two under the left strip, one where the right-hand way ends
  for (const [x, y] of [[-128, -104], [-85, -124], [set.rightX, -158]] as const) {
    nails.push(...pair(x, y + 8, x > 0 ? set.sideR : set.side));
    walls.push(...cup(x, y, 9, 13));
    mouths.push({ id: 'side', x0: x - 9, x1: x + 9, y: y - 2 });
  }

  // the right-hand way: gate, flap mouth, big mouth, V mouth, each floor sloping down to the left
  mouths.push({ id: 'gate', x0: 171, x1: 191, y: 20, pass: true });
  walls.push(...chain([[170, 28], [170, 12]]), ...chain([[192, 28], [192, 12]]));
  walls.push(...chain([[213, 0], [202, -4]]), ...chain([[202, -4], [179.5, -12]], { door: 'den' }), ...chain([[179.5, -12], [166, -17]]));
  mouths.push({ id: 'den', x0: 167, x1: 206, y: -18, door: 'den' });
  walls.push(...chain([[210, -40], [186, -48]]), ...chain([[186, -48], [126, -68]], { door: 'big' }), ...chain([[126, -68], [116, -71]]));
  mouths.push({ id: 'big', x0: 122, x1: 190, y: -72, door: 'big' });
  walls.push(...chain([[106, -84], [101, -86]]), ...chain([[101, -86], [62, -99.5]], { door: 'v' }), ...chain([[62, -99.5], [58, -101]]));
  mouths.push({ id: 'v', x0: 58, x1: 104, y: -103, door: 'v' });

  mouths.push({ id: 'out', x0: -30, x1: 30, y: -217 });
  return {
    nails,
    walls,
    rails: [
      { x: 0, y: HIGH, r: OUT, ax: 1, ay: 0, bx: 0, by: 1 },
      { x: 0, y: HIGH, r: OUT, ax: 0, ay: 1, bx: -1, by: 0 },
      { x: 0, y: -HIGH, r: OUT, ax: -1, ay: 0, bx: -0.28, by: -0.96 },
      { x: 0, y: -HIGH, r: OUT, ax: 0.96, ay: -0.28, bx: 1, by: 0 },
      { x: 0, y: HIGH, r: IN, ax: -0.8, ay: 0.6, bx: -1, by: 0 },
      { x: 0, y: -HIGH, r: IN, ax: -1, ay: 0, bx: -0.1, by: -0.995 },
      { x: 0, y: -HIGH, r: IN, ax: 0.1, ay: -0.995, bx: 0.8, by: -0.6 },
    ],
    mouths,
    wheels,
    muzzle: { x: -0.6 * 207, y: -HIGH - 0.8 * 207, dx: -0.8, dy: 0.6 },
    entry: { x: -158, y: 132 },
    foul: -188,
  };
}
