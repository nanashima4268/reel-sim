import { type PayTable, THEMES } from './art.ts';
import { printPanels } from './print.ts';
import { SYMBOL_SVG } from './symbols.ts';
import { type Chassis, PANEL_CHASSIS } from './chassis.ts';

/** Material settings every theme gives the cabinet. */
export interface SkinTheme {
  id: string;
  name: string;
  frame: { color: string; metalness: number; roughness: number };
  deck: { color: string; metalness: number; roughness: number };
  /** LED lens colour */
  gem: string;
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
 * - normal: printed top panel and pay panel above the reels (normal machines)
 * - lcd: a large LCD above the reels, the pay table moves to the lower panel (AT machines)
 */
export interface Skin {
  id: string;
  layout: 'normal' | 'lcd';
  chassis: Chassis;
  /** the fox mask that closes over the LCD */
  mask?: boolean;
  themes: SkinTheme[];
  symbols: Record<string, string>;
  /** the bonus lamp: machine #1's swallow, or a plain lantern (machine #3's placeholder) */
  lamp: boolean | 'lantern';
  panels(theme: number, pays: PayTable, size: PanelSizes): Promise<PanelArt>;
}

export const M1_SKIN: Skin = {
  id: 'm1',
  layout: 'normal',
  chassis: PANEL_CHASSIS,
  themes: THEMES,
  symbols: SYMBOL_SVG,
  lamp: true,
  async panels(i, pays, s) {
    const t = THEMES[i];
    return printPanels(s, pays, SYMBOL_SVG, { ruby: false, variant: t.id, accent: t.gem });
  },
};
