// Travel in mm and radians. Evaluate against the input clock, never frame count.
function stroke(u: number) {
  return u * u * (3 - 2 * u);
}

/** a stop button's cap (mm above its seat), `ms` after the press; it is let go `heldMs` after the press (Infinity: still held) */
export function capHeight(ms: number, heldMs = 64) {
  const up = Math.max(24, heldMs);
  if (ms <= 0 || ms >= up + 62) return 5;
  if (ms < 24) return 5 - 3 * stroke(ms / 24);
  if (ms < up) return 2;
  const u = (ms - up) / 62;
  return 2 + 3 * stroke(u) + 0.24 * Math.sin(Math.PI * u) ** 2;
}

/** the lever's full swing, about 12 degrees: between the 5-6 measured on one machine and what still reads on screen (docs/research/controls.md) */
const SWING = 0.21;

/** the lever's angle (rad), `ms` after it is pulled; it is let go `heldMs` after the pull (Infinity: still held) */
export function leverAngle(ms: number, heldMs = 54) {
  const up = Math.max(54, heldMs);
  if (ms <= 0 || ms >= up + 110) return 0;
  if (ms < 54) return SWING * stroke(ms / 54);
  if (ms < up) return SWING;
  const u = (ms - up) / 110;
  return SWING * Math.cos(2 * Math.PI * u) * (1 - u * u) ** 2 * Math.exp(-5 * u * u);
}
