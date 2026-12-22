import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HALL_LOOKS } from '../src/front/hall.ts';
import { HALL } from '../src/machines/registry.ts';

test('every machine has a hall of its own', () => {
  expect(Object.keys(HALL_LOOKS).sort()).toEqual([...HALL].sort());
});

test('the hall cannot know anything about the game', () => {
  const source = readFileSync('src/front/hall.ts', 'utf8');
  const from = [...source.matchAll(/from '([^']+)'/g)].map((m) => m[1]).filter((f) => !f.startsWith('three'));
  expect(from).toEqual(['./chassis.ts']);
});
