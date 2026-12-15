import { expect, test } from 'vitest';
import { MedalBalance } from '../src/front/medal-balance.ts';

test('replay preserves tray and box across overflow, refill and emptying', () => {
  const replay = () => {
    const balance = new MedalBalance();
    return [139, 145, 245, 196, 147, 100, 0].map((total) => [balance.reconcile(total), balance.boxed]);
  };
  expect(replay()).toEqual([[139, 0], [49, 96], [53, 192], [4, 192], [0, 147], [0, 100], [0, 0]]);
  expect(replay()).toEqual(replay());
});
