/** machine #2's screen, in millimetres of the cabinet (x centred, y up). It surrounds the reel windows. */
export const LCD_RECT = { x0: -179, x1: 179, y0: -72, y1: 215 };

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
  /** reels: drum radius, distance between centres, and the width of one tape, of one window and the panel's window height */
  reelRadius: number;
  pitch: number;
  tapeWidth: number;
  windowW: number;
  windowH: number;
  /** width of the printed panels, and how far the upper one stands out */
  panelW: number;
  topZ: number;
  /** printed panels [bottom, top]; without `pay` the upper panel reaches down to the reel panel */
  panels: { top: [number, number]; pay: [number, number] | null; reel: [number, number]; lower: [number, number] };
  /** y of the trims above and below the lower panel */
  trims: [number, number];
  /** screen opening, or null for a machine without an LCD */
  lcd: { x0: number; x1: number; y0: number; y1: number } | null;
  hinges: number[];
  /** black backing of the lower panel [height, centre y] */
  apron: [number, number];
  /** 7-segment displays: centre y and scale, centre x of credit, payout and games, and the plate behind them [centre x, width] */
  displays: { y: number; scale: number; x: [number, number, number]; plate: [number, number] };
  /** status plates: centre x and y, width and height */
  status: Record<string, [x: number, y: number, w: number, h: number]>;
  /** windows beside the reels that light up on an announcement: centre x and y, width and height */
  notices?: Record<'art' | 'bonus', [x: number, y: number, w: number, h: number]>;
  /** bonus lamp: x, y and size */
  lamp: [x: number, y: number, size: number];
  /** how far the whole console is raised, the depth of its top, the length of the lever, half its width, the lock's x and the pitch of the stops */
  console: { lift: number; depth: number; arm: number; half: number; lock: number; stops: number };
  /** camera framings [width, height, centre y] */
  focus: [number, number, number];
  aim: [number, number, number];
}

/**
 * Machine #1: the proportions shared by the medal machines of seven makers since 2020 (docs/research/cabinet-normal.md,
 * docs/decisions/0017-m1-cabinet-of-its-day.md). From the top edge: crown light 2-72, small sign 82-167,
 * windows 281-387, stops 472, lower panel 516-677. The front is built by door-crown.ts.
 */
export const CROWN_CHASSIS: Chassis = {
  top: 334,
  bottom: -476,
  rear: -262,
  skin: 8,
  backing: [-250, 2],
  reelRadius: 107,
  pitch: 93,
  tapeWidth: 78,
  windowW: 84,
  windowH: 106,
  panelW: 385,
  topZ: 56,
  panels: { top: [167, 252], pay: null, reel: [-80, 146], lower: [-343, -182] },
  trims: [-177, -348],
  lcd: null,
  hinges: [-380, 0, 250],
  apron: [190, -262],
  displays: { y: -67, scale: 0.62, x: [-72, 72, 0], plate: [0, 222] },
  status: {
    '3BET': [-166, 34, 30, 30],
    '2BET': [-166, 0, 30, 30],
    '1BET': [-166, -34, 30, 30],
    START: [166, 34, 46, 18],
    REPLAY: [166, 0, 46, 18],
    WAIT: [166, -34, 46, 18],
  },
  lamp: [0, 99, 31],
  console: { lift: 35, depth: 0.62, arm: 44, half: 225, lock: 200, stops: 52 },
  focus: [440, 407, -15],
  aim: [276, 318, -23],
};

/**
 * Machine #2: the proportions shared by the medalless AT machines of seventeen makers' groups (docs/research/cabinet-medalless.md,
 * docs/decisions/0019-m2-cabinet-of-its-day.md). From the top edge: LCD 119-406 with the windows (280-387) in it,
 * stops 474, lower panel 508-673. The front is built by door-crystal.ts.
 */
export const LCD_CHASSIS: Chassis = {
  top: 334,
  bottom: -476,
  rear: -262,
  skin: 8,
  backing: [-250, 2],
  reelRadius: 105,
  pitch: 90.5,
  tapeWidth: 77,
  windowW: 83,
  windowH: 107,
  panelW: 374,
  topZ: 60,
  panels: { top: [232, 288], pay: null, reel: [LCD_RECT.y0, LCD_RECT.y1], lower: [-339, -174] },
  trims: [-168, -345],
  lcd: LCD_RECT,
  hinges: [-380, 0, 250],
  apron: [188, -256],
  // on the console top, left of MAX BET (its own coordinates)
  displays: { y: 11, scale: 0.42, x: [0, -171, -138], plate: [-152, 74] },
  status: Object.fromEntries(['1BET', '2BET', '3BET', 'START', 'REPLAY', 'WAIT'].map((name, i) => [name, [-176 + (i % 3) * 24, -6 - Math.floor(i / 3) * 9, 22, 7.2]])),
  lamp: [0, 0, 1],
  console: { lift: 33, depth: 0.62, arm: 44, half: 225, lock: 190, stops: 51.5 },
  focus: [478, 452, 22],
  aim: [276, 318, -20],
};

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
  reelRadius: 125,
  pitch: 93,
  tapeWidth: 78,
  windowW: 85,
  windowH: 122,
  panelW: 392,
  topZ: -2,
  panels: { top: [99, 276], pay: null, reel: [-113, 97], lower: [-359, -199] },
  trims: [-193, -364],
  lcd: { x0: -105, x1: 105, y0: 111, y1: 266 },
  hinges: [-400, 0, 215],
  apron: [190, -281],
  displays: { y: -88, scale: 0.8, x: [-58, 58, 0], plate: [0, 160] },
  status: {
    '3BET': [-168.5, -8, 40, 19],
    '2BET': [-168.5, -30, 40, 19],
    '1BET': [-168.5, -52, 40, 19],
    START: [-112, -88, 40, 11],
    REPLAY: [112, -81, 46, 11],
    WAIT: [112, -95, 46, 11],
  },
  notices: { art: [-168.5, 36, 52, 62], bonus: [168.5, 0, 48, 124] },
  lamp: [0, 0, 1],
  console: { lift: 17, depth: 0.62, arm: 44, half: 225, lock: 200, stops: 51 },
  focus: [446, 486, 60],
  aim: [296, 300, -48],
};
