import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { HALL_LOOKS } from '../src/front/hall.ts';
import { madeUpDays } from '../src/front/neighbours.ts';
import { HALL } from '../src/machines/registry.ts';

test('every machine has a hall of its own', () => {
  expect(Object.keys(HALL_LOOKS).sort()).toEqual([...HALL].sort());
});

test('the hall and the neighbours cannot know anything about the game', () => {
  const imports = (file: string) => [...readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => m[1]);
  expect(imports('src/front/hall.ts').sort()).toEqual(['./chassis.ts', './neighbours.ts']);
  expect(imports('src/front/neighbours.ts')).toEqual(['./counter-data.ts']);
});

test('the figures on the neighbours are fixed, and differ from one to the next', () => {
  for (const type of ['normal', 'at', 'art'] as const) {
    expect(madeUpDays(type, 0)).toEqual(madeUpDays(type, 0));
    expect(madeUpDays(type, 0)[0].hits.length).not.toBe(madeUpDays(type, 1)[0].hits.length);
    for (const day of madeUpDays(type, 0)) expect(day.games).toBeGreaterThan(day.start);
  }
});
