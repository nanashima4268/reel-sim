/** Printed panel artwork for "ラッキースワロー", drawn on canvases. Original artwork. */


/**
 * Canvas pixels per millimetre of the big printed panels: lettering, symbols and rules are drawn
 * from code at this density; the painted backgrounds keep their own resolution.
 */
export const PRINT_DENSITY = 6;

export interface Theme {
  id: string;
  name: string;
  frame: { color: string; metalness: number; roughness: number };
  deck: { color: string; metalness: number; roughness: number };
  gem: string;
  /** the crown's coloured resin, unlit */
  resin: string;
  /** backlight strength of printed panels */
  glow: number;
}

export const THEMES: Theme[] = [
  {
    id: 'A',
    name: '銀メッキ＋青空と赤',
    frame: { color: '#a3a8b4', metalness: 0.72, roughness: 0.36 },
    deck: { color: '#c4c8d2', metalness: 0.7, roughness: 0.34 },
    gem: '#ff4466',
    resin: '#5c000e',
    glow: 0.85,
  },
  {
    id: 'B',
    name: 'ガンメタ＋夜空の紺と金',
    frame: { color: '#4c505c', metalness: 0.6, roughness: 0.36 },
    deck: { color: '#5a5e6a', metalness: 0.7, roughness: 0.35 },
    gem: '#ffcc33',
    resin: '#7a4a00',
    glow: 0.9,
  },
  {
    id: 'C',
    name: '白パール＋桜色と若草',
    frame: { color: '#f6f3ee', metalness: 0.35, roughness: 0.2 },
    deck: { color: '#ece8e2', metalness: 0.3, roughness: 0.3 },
    gem: '#7ee06a',
    resin: '#1c4a12',
    glow: 0.7,
  },
];

/** swallow silhouette, unit size ~2 wide, nose at +x. Returns path commands usable by canvas and THREE.Shape. */
export function swallowPath(p: { moveTo(x: number, y: number): void; bezierCurveTo(a: number, b: number, c: number, d: number, e: number, f: number): void; lineTo(x: number, y: number): void }) {
  // top view of a swallow: small head, long scythe wings, long forked tail. Nose at +x, ~2 units wide.
  p.moveTo(1.0, 0);
  p.bezierCurveTo(0.97, 0.13, 0.78, 0.18, 0.55, 0.14);
  p.bezierCurveTo(0.3, 0.45, -0.1, 0.85, -0.75, 1.0);
  p.bezierCurveTo(-0.45, 0.65, -0.15, 0.32, 0.0, 0.12);
  p.bezierCurveTo(-0.2, 0.1, -0.35, 0.08, -0.45, 0.06);
  p.lineTo(-1.25, 0.5);
  p.lineTo(-0.7, 0);
  p.lineTo(-1.25, -0.5);
  p.lineTo(-0.45, -0.06);
  p.bezierCurveTo(-0.35, -0.08, -0.2, -0.1, 0.0, -0.12);
  p.bezierCurveTo(-0.15, -0.32, -0.45, -0.65, -0.75, -1.0);
  p.bezierCurveTo(-0.1, -0.85, 0.3, -0.45, 0.55, -0.14);
  p.bezierCurveTo(0.78, -0.18, 0.97, -0.13, 1.0, 0);
}

const canvasOf = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return { c, g: c.getContext('2d')! };
};

export interface PayTable {
  /** active lines, printed beside the window */
  lines: number;
  rows: [string[], string][];
  note: string;
}

/** small lamp plate text (BET lamps etc.) */
export function plate(text: string): HTMLCanvasElement {
  const { c, g } = canvasOf(200, 64);
  g.fillStyle = '#1a0d0d';
  g.fillRect(0, 0, 200, 64);
  g.font = '700 42px Gauge,sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(text, 100, 34);
  return c;
}
