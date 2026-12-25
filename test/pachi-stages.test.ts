import { describe, expect, test } from 'vitest';
import { STAGES, Voyage } from '../src/front/pachi/lcd/stages.ts';

describe('the places the ship sails through', () => {
  test('follow from the seed and the count of draws alone', () => {
    const route = (seed: number) => {
      const v = new Voyage(seed);
      return Array.from({ length: 400 }, () => (v.next(), v.at));
    };
    expect(route(31)).toEqual(route(31));
    expect(route(31)).not.toEqual(route(32));
  });
  test('change every 6 to 11 draws, always to another one, and all are seen', () => {
    const v = new Voyage(5);
    const seen = new Set([v.at]);
    let stay = 0;
    for (let i = 0; i < 1000; i++) {
      const before = v.at;
      stay++;
      if (!v.next()) {
        expect(v.at).toBe(before);
        continue;
      }
      expect(v.at).not.toBe(before);
      expect(stay).toBeGreaterThanOrEqual(6);
      expect(stay).toBeLessThanOrEqual(11);
      seen.add(v.at);
      stay = 0;
    }
    expect(seen.size).toBe(STAGES.length);
  });
});
