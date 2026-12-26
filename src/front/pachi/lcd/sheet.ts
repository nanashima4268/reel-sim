/** Where the pieces lie on public/lcd/aurora-parts.webp (2048 x 1024, from tools/blender/lcd_parts.py): x, y, width, height in pixels */
export interface Cell { box: [number, number, number, number]; root?: [number, number] }
const at = (i: number): Cell => ({ box: [1032 + (i % 4) * 256, i < 4 ? 0 : 234, 246, i < 4 ? (i === 1 ? 246 : 232) : 264] });
export const PARTS = {
  wheel: { box: [2, 2, 516, 516] } as Cell,
  /** crystals that grow up out of a root */
  crestA: { box: [528, 24, 484, 470], root: [0.5, 0.92] } as Cell,
  crestB: { box: [528, 520, 484, 380], root: [0.5, 0.92] } as Cell,
  /** the instruments of figures 1 to 8 */
  tools: Array.from({ length: 8 }, (_, i) => at(i)),
  ball: { box: [20, 842, 164, 164] } as Cell,
  shelf: { box: [215, 880, 690, 142] } as Cell,
  stand: { box: [915, 880, 300, 142] } as Cell,
  cradle: { box: [1240, 900, 240, 80] } as Cell,
};
