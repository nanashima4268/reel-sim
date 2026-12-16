/**
 * Display lettering for printed panels: every letter gets its own size, height and turn, over stacked
 * outlines, an extruded side and a metal face with a horizon line (docs/research/cabinet-type.md).
 */
export interface Lettering {
  /** middle of the baseline, total width and the height of a capital of size 1 */
  x: number;
  y: number;
  w: number;
  h: number;
  font: string;
  /** size, lift (in capitals) and turn (radians) of a letter at u, 0 left to 1 right */
  size?: (u: number) => number;
  lift?: (u: number) => number;
  turn?: (u: number) => number;
  /** face colours from the top of a capital to the baseline */
  face: [number, string][];
  /** outer outline, and the bright rim inside it, as fractions of a capital */
  outline: number;
  rim: number;
  ink: string;
  /** how far the side runs down, in the panel's units, and its lower and upper colour */
  depth: number;
  side: [string, string];
}

const flat = () => 0;

export function lettering(g: CanvasRenderingContext2D, text: string, o: Lettering) {
  const { size = () => 1, lift = flat, turn = flat } = o;
  g.save();
  g.font = `100px ${o.font}`;
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  const at = (i: number) => (text.length > 1 ? i / (text.length - 1) : 0);
  const letters = [...text].map((char, i) => {
    const m = g.measureText(char);
    return { char, u: at(i), size: size(at(i)), advance: m.width, height: m.actualBoundingBoxAscent };
  });
  const cap = Math.max(...letters.map((l) => l.height));
  const total = letters.reduce((sum, l) => sum + l.advance * l.size, 0);
  const each = (dy: number, paint: (char: string) => void) => {
    let left = -total / 2;
    for (const l of letters) {
      g.save();
      g.translate(o.x, o.y + dy);
      g.scale(o.w / total, o.h / cap);
      g.translate(left + (l.advance * l.size) / 2, -lift(l.u) * cap);
      g.rotate(turn(l.u));
      g.scale(l.size, l.size);
      g.translate(-l.advance / 2, 0);
      paint(l.char);
      g.restore();
      left += l.advance * l.size;
    }
  };
  const stroke = (dy: number, style: string | CanvasGradient, width: number) => {
    g.strokeStyle = style;
    g.lineWidth = cap * width;
    each(dy, (char) => g.strokeText(char, 0, 0));
  };
  const down = (stops: [number, string][]) => {
    const paint = g.createLinearGradient(0, -cap, 0, 0);
    for (const [at, color] of stops) paint.addColorStop(at, color);
    return paint;
  };
  // all outer layers first, so that no letter's outline covers its neighbour's face
  for (let d = o.depth; d > 0; d -= 0.35) stroke(d, o.ink, o.outline * 2.2);
  for (let d = o.depth - 0.7; d > 0; d -= 0.35) stroke(d, o.side[d > o.depth / 2 ? 0 : 1], o.rim * 2.4);
  stroke(0, o.ink, o.outline * 2);
  stroke(0, down([[0, '#fffbe0'], [0.5, '#ffe9a0'], [1, '#c97a10']]), o.rim * 2.4);
  stroke(0, o.ink, o.rim * 0.8);
  g.fillStyle = down(o.face);
  each(0, (char) => g.fillText(char, 0, 0));
  g.restore();
}
