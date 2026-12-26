import type { PachiSpec } from '../engine/pachi/game.ts';
import type { OmenTable } from '../engine/pachi/omen.ts';

/**
 * Pachinko machine #1, 極光航路 (docs/decisions/0035-aurora-route.md). Times of draws are placeholders
 * for the presentation of stage 4: only 3.0 s with full holds and 1.0 s on the right are measured.
 */
export const P1: PachiSpec = {
  jackpot: 328, // 1/199.8
  small: 860, // with the jackpot 1/55.2
  entry: 26214, // 40.0%
  rounds: { first: 3, rush: 10 },
  saving: 96, // and up to 4 held balls after it
  prize: { heso: 3, side: 5, den: 1, big: 15, v: 1 },
  count: 10,
  roundTime: 29,
  opening: 6,
  interval: 1.5,
  ending: 6,
  small3: [0.6, 1.7, 2],
  gate: {
    normal: { p: 656, draw: 10, open: 0.2, count: 1 },
    saving: { p: 65400, draw: 0.5, open: 3, count: 10 },
  },
  miss: [
    [{ id: 'long', seconds: 10, weight: 88 }, { id: 'reach', seconds: 22, weight: 10 }, { id: 'super', seconds: 60, weight: 2 }],
    [{ id: 'mid', seconds: 7, weight: 90 }, { id: 'reach', seconds: 22, weight: 8.4 }, { id: 'super', seconds: 60, weight: 1.6 }],
    [{ id: 'mid', seconds: 5, weight: 92 }, { id: 'reach', seconds: 22, weight: 6.8 }, { id: 'super', seconds: 60, weight: 1.2 }],
    [{ id: 'short', seconds: 2.5, weight: 93.5 }, { id: 'reach', seconds: 22, weight: 5.5 }, { id: 'super', seconds: 60, weight: 1 }],
  ],
  savingMiss: [{ id: 'quick', seconds: 0.5, weight: 97 }, { id: 'quickReach', seconds: 6, weight: 3 }],
  win: [{ id: 'reach', seconds: 22, weight: 15 }, { id: 'super', seconds: 60, weight: 85 }],
  savingWin: [{ id: 'quickReach', seconds: 6, weight: 100 }],
  rest: 0.5,
  complete: 95000,
};

/**
 * How often a held ball gets which look, by what it is worth (src/engine/pachi/omen.ts). Set so that a look keeps what
 * magazines give for machines of today: green about 8 in 100, red about 60, gold about 90 (docs/research/pachinko-omens.md).
 */
export const P1_OMENS: OmenTable = {
  //      plain blink blue green red gold rainbow
  looks: {
    win: [8, 5, 10, 18, 42, 13, 4],
    super: [29.3, 8, 18, 30, 14, 0.7, 0],
    reach: [49, 14, 20, 17, 0, 0, 0],
    none: [95.45, 3.3, 1.25, 0, 0, 0, 0],
  },
  warned: { win: 0.45, super: 0.3, reach: 0.08, none: 0.007 },
  whole: { win: 0.95, super: 0.9, reach: 0.75, none: 0.15 },
};
