import { expect, it } from 'vitest';
import { proof } from '../src/machines/p1-proof.ts';

// Changes with any change of the board, the nails, the ball physics or the draws: then write the new number here, and
// compare it once on an iPhone (docs/specs/pachinko.md).
it('machine #1 plays the same from the same seed, to the last bit', () => {
  expect(proof(300)).toEqual({ balls: 624, hash: 1201163116 });
});
