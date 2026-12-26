/**
 * The measurements of machine p1's frame, in millimetres: the middle of the ball field is the origin (p1-board.ts), the
 * board's face z = 0, the player at +z. Sizes shared by seven machines are in docs/research/pachinko-cabinet.md; depths
 * and everything about looks are our own.
 */
export const FRAME = {
  half: 260,
  top: 324,
  bottom: -485,
  /** back of the works behind the frame, and the depth of the outer frame that stands in the island */
  rear: -150,
  shell: [-84, -14] as const,
  /** the glass, and the door's face that everything stands on */
  glass: 27,
  face: 34,
  /** how far stand out from the face: the silver edges, the speakers, and what the name and the ice at the top are raised by */
  side: 38,
  horn: 78,
  brow: 48,
  /** the opening: half circles of this radius round (0, +-high) */
  opening: 217,
  high: 14,
  /** where the ice ends and the upper tray begins; the lower tray; the plate at the foot */
  ice: -236,
  upper: [-340, -240] as const,
  lower: [-409, -343] as const,
  foot: -411,
  handle: [197, -382] as const,
  button: [0, -285] as const,
  title: { y: 276, size: 54, pitch: 60 },
  speaker: { x: 217, y: 281, r: 32 },
  /** the LCD's picture, and how deep it lies: as large as the balls' ways leave room for (docs/research/pachinko-cabinet.md) */
  lcd: { x0: -134, x1: 138, y0: -50, y1: 150, z: -48 },
};
/** the upper corner of the ball lending unit, at the machine's left */
export const UNIT = { x: -FRAME.half - 45, y: FRAME.top - 1.5, z: 14 };
