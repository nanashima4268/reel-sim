/** machine #2's screen, in millimetres of the cabinet (x centred, y up) */
export const LCD_RECT = { x0: -156, x1: 156, y0: 134, y1: 350 };

/**
 * The measurements a cabinet is built from, in millimetres. The centre of the reel windows is always
 * y = 0 and the front face z = 0, so a chassis moves everything else around the reels.
 * Generic proportions, not those of any one real cabinet.
 */
export interface Chassis {
  /** outer box: total height is top - bottom, `rear` is the back face and `skin` its thickness */
  top: number;
  bottom: number;
  rear: number;
  skin: number;
  /** centre and depth of the dark sheet behind the drums */
  backing: [z: number, depth: number];
  /** reels: distance between centres, and the width of one tape, of one window and the panel's window height */
  pitch: number;
  tapeWidth: number;
  windowW: number;
  windowH: number;
  /** printed panels [bottom, top]; without `pay` the upper panel reaches down to the reel panel */
  panels: { top: [number, number]; pay: [number, number] | null; reel: [number, number]; lower: [number, number] };
  /** y of the bars between the panels, and of the trims above and below the lower panel */
  bars: number[];
  trims: [number, number];
  /** screen opening, or null for a machine without an LCD */
  lcd: { x0: number; x1: number; y0: number; y1: number } | null;
  /** side mouldings: [y, outside edge, front projection] */
  stations: [number, number, number][];
  /** side lamps from the bottom: [centre y, z, cells, pitch] */
  banks: [number, number, number, number][];
  hinges: number[];
  /** black backing of the lower panel [height, centre y] */
  apron: [number, number];
  /** 7-segment displays: centre y and scale */
  displays: [y: number, scale: number];
  /** status plates left of the windows: centre x and width */
  status: [x: number, width: number];
  /** bonus lamp: y and size */
  lamp: [y: number, size: number];
  /** how far the whole console is raised, the depth of its top and the length of the lever */
  console: { lift: number; depth: number; arm: number };
  /** camera framings [width, height, centre y] */
  focus: [number, number, number];
  aim: [number, number, number];
}

const STANDARD: Chassis = {
  top: 424,
  bottom: -386,
  rear: -285,
  skin: 18,
  backing: [-276, 10],
  pitch: 80,
  tapeWidth: 66,
  windowW: 72,
  windowH: 122,
  panels: { top: [240, 400], pay: [112, 234], reel: [-125, 105], lower: [-315, -223] },
  bars: [237, 109, -129],
  trims: [-211, -317],
  lcd: null,
  stations: [
    [-386, 228, 65], [-374, 237.5, 84], [-333, 237.5, 72], [-313, 233, 41],
    [-226, 233, 40], [-210, 237.5, 84], [-192, 237.5, 97], [-153, 237.5, 94],
    [-126, 234, 61], [-102, 232, 45], [99, 232, 44], [119, 237.5, 57],
    [378, 237.5, 57], [399, 234, 56], [416, 222, 44],
  ],
  banks: [[-267, 36, 4, 22], [0, 43, 8, 24], [251, 57, 10, 25]],
  hinges: [-278, 44, 315],
  apron: [155, -259],
  displays: [-101, 1],
  status: [-145, 36],
  lamp: [-103, 26],
  console: { lift: 0, depth: 1, arm: 59 },
  focus: [438, 407, -50],
  aim: [256, 318, -58],
};

/** machine #1: four printed panels */
export const PANEL_CHASSIS = STANDARD;

/** machine #2: a large LCD above the reels, close view with the whole screen in frame */
export const LCD_CHASSIS: Chassis = { ...STANDARD, bars: [109, -129], lcd: LCD_RECT, focus: [414, 662, 68] };

/**
 * Machine #3: the proportions shared by ART machines of 2009-2010 (docs/research/cabinet-art.md,
 * docs/decisions/0016-m3-cabinet-of-its-day.md). From the top edge: LCD 35-190, reels 301, stops 457,
 * lower panel 500-660; about 400 deep including the lever.
 */
export const ART_CHASSIS: Chassis = {
  top: 301,
  bottom: -509,
  rear: -268,
  skin: 8,
  backing: [-258, 2],
  pitch: 93,
  tapeWidth: 78,
  windowW: 85,
  windowH: 122,
  panels: { top: [99, 276], pay: null, reel: [-113, 90], lower: [-359, -199] },
  bars: [94.5, -117],
  trims: [-193, -364],
  lcd: { x0: -105, x1: 105, y0: 111, y1: 266 },
  stations: [
    [-509, 228, 65], [-497, 237.5, 84], [-392, 237.5, 72], [-370, 233, 41],
    [-209, 233, 40], [-193, 237.5, 50], [-175, 237.5, 57], [-136, 237.5, 54],
    [-109, 234, 48], [-82, 232, 45], [66, 232, 44], [86, 237.5, 57],
    [255, 237.5, 57], [276, 234, 56], [293, 222, 44],
  ],
  banks: [[-288, 36, 6, 22], [-8, 43, 5, 24], [170, 57, 6, 25]],
  hinges: [-400, 0, 215],
  apron: [190, -281],
  displays: [-86.5, 0.8],
  status: [-155, 24],
  lamp: [-87, 18],
  console: { lift: 17, depth: 0.62, arm: 44 },
  focus: [430, 486, 60],
  aim: [296, 300, -48],
};
