import type { PachiSpec } from '../engine/pachi/game.ts';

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
