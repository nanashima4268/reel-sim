// Travel in mm and radians. Evaluate against the input clock, never frame count.
function stroke(u: number) {
  return u * u * (3 - 2 * u);
}

export function capHeight(ms: number) {
  if (ms <= 0 || ms >= 126) return 5;
  if (ms < 24) return 5 - 3 * stroke(ms / 24);
  if (ms < 64) return 2;
  const u = (ms - 64) / 62;
  return 2 + 3 * stroke(u) + 0.24 * Math.sin(Math.PI * u) ** 2;
}

export function leverAngle(ms: number) {
  if (ms <= 0 || ms >= 240) return 0;
  if (ms < 54) return 0.45 * stroke(ms / 54);
  const u = (ms - 54) / 186;
  return 0.45 * Math.cos(2 * Math.PI * u) * (1 - u * u) ** 2 * Math.exp(-5 * u * u);
}
