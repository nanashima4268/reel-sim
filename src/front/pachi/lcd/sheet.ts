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

/** public/lcd/aurora-lamps.webp (1536 x 768, from tools/blender/lcd_lamps.py): the lanterns by the studio's light, and below them by their own */
export const LAMPS = { size: [1536, 768] as const, unit: 75, foot: 0.40, wide: [2.6, 2.9, 3.3, 3.5, 4.0, 4.18] };
/** public/lcd/aurora-telegraph.webp (1536 x 768, tools/blender/lcd_telegraph.py): parts by their middle and half their size, in its units (75 pixels, y up from below) */
export const TELE = { size: [20.48, 10.24] as const, dial: [5.0, 5.12, 4.95, 4.95], pointer: [13.0, 8.55, 2.5, 0.75], root: 11.6, cap: [11.75, 5.2, 1.6, 1.6], gauge: [15.3, 5.2, 1.75, 1.75], needle: [18.35, 5.2, 0.8, 0.3], pin: 18.0, rail: [15.4, 1.5, 5.0, 1.45] };
/** public/lcd/aurora-words.webp (2048 x 1536 at full size, tools/blender/lcd_letters.py): x, y, width, height in shares from the upper left */
const word = (x: number, y: number, w: number, h: number) => [x / 20.48, y / 15.36, w / 20.48, h / 15.36] as const;
export const WORDS = { slow: word(0.06, 0.02, 10.2, 3.66), half: word(10.28, 0.02, 10.18, 3.66), full: word(0.02, 3.68, 13.5, 4.75), light: word(13.5, 4.2, 6.96, 3.5), break: word(0.02, 8.4, 11.7, 6.94), splinter: (i: number) => word(12 + (i % 3) * 2.78, 8.5 + Math.floor(i / 3) * 3.35, 2.78, 3.35) };
