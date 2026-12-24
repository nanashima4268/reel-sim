/**
 * The measurements of machine p1's frame, in millimetres: the middle of the ball field is the origin (p1-board.ts), the
 * board's face z = 0, the player at +z. Sizes shared by seven machines are in docs/research/pachinko-cabinet.md; depths
 * and everything about looks are our own.
 */
export const FRAME = {
  half: 260,
  top: 324,
  bottom: -485,
  /** back of the box */
  rear: -150,
  /** the glass, and the door's face that everything stands on */
  glass: 27,
  face: 34,
  /** the opening: half circles of this radius round (0, +-high) */
  opening: 217,
  high: 14,
  /** where the ice ends and the upper tray begins; the lower tray; the plate at the foot */
  ice: -236,
  upper: [-340, -240] as const,
  lower: [-409, -343] as const,
  foot: -411,
  handle: [196, -373] as const,
  button: [0, -285] as const,
  title: { y: 276, size: 54, pitch: 60 },
  speaker: { x: 217, y: 281, r: 32 },
  /** the LCD's visible picture, and how deep it lies */
  lcd: { x0: -130, x1: 130, y0: -30, y1: 130, z: -48 },
};
