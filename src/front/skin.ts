import type { PayTable } from './art.ts';
import type { Chassis } from './chassis.ts';

/** Material settings every theme gives the cabinet. */
export interface SkinTheme {
  id: string;
  name: string;
  frame: { color: string; metalness: number; roughness: number };
  deck: { color: string; metalness: number; roughness: number };
  /** LED lens colour */
  gem: string;
  /** the crown's coloured resin, where a machine has one */
  resin?: string;
  /** backlight strength of printed panels */
  glow: number;
}

/** Panel sizes in millimetres, as the cabinet lays them out. */
export interface PanelSizes {
  top: [number, number];
  pay: [number, number];
  reel: [number, number];
  lower: [number, number];
}

/** Canvases for one theme. `pay` is unused by the LCD layout (its pay table sits on the lower panel). */
export interface PanelArt {
  top: HTMLCanvasElement;
  pay?: HTMLCanvasElement;
  reel: HTMLCanvasElement;
  lower: HTMLCanvasElement;
}

/**
 * Everything that makes a cabinet one machine's: artwork, colour schemes and layout.
 * - crown: a lit crown over a small sign, for machine #1 (door-crown.ts)
 * - lcd: a screen that surrounds the reels, for machine #2 (door-crystal.ts)
 * - shrine: an LCD above the reels with a moving mask, for machine #3 (door-shrine.ts)
 */
export interface Skin {
  id: string;
  layout: 'crown' | 'lcd' | 'shrine';
  chassis: Chassis;
  /** the fox mask that closes over the LCD */
  mask?: boolean;
  themes: SkinTheme[];
  symbols: Record<string, string>;
  /** pixels of one printed symbol, in the proportions of the reel's cell (default 360 x 180) */
  cell?: [number, number];
  /** artwork of the status plates; without it they are plain text */
  plate?: (name: string) => HTMLCanvasElement;
  /** the bonus lamp of machine #1 */
  lamp: boolean;
  /** artwork of the windows that light up on an announcement (chassis.notices) */
  notice?: (name: 'art' | 'bonus') => HTMLCanvasElement;
  panels(theme: number, pays: PayTable, size: PanelSizes): Promise<PanelArt>;
}
