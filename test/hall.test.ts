import { readFileSync } from 'node:fs';
import * as T from 'three';
import { expect, test } from 'vitest';
import { hallScene } from '../src/front/finishes.ts';
import { HALL_LOOKS } from '../src/front/hall.ts';
import { madeUpDays } from '../src/front/neighbours.ts';
import { PACHI } from '../src/machines/names.ts';
import { HALL } from '../src/machines/registry.ts';

test('every machine has a hall of its own', () => {
  expect(Object.keys(HALL_LOOKS).sort()).toEqual([...HALL, ...PACHI].sort());
});

test('the hall and the neighbours cannot know anything about the game', () => {
  const imports = (file: string) => [...new Set([...readFileSync(file, 'utf8').matchAll(/from '(\.[^']+)'/g)].map((m) => m[1]))];
  expect(imports('src/front/hall.ts').sort()).toEqual(['./chassis.ts', './graphics.ts', './hall-lender.ts', './hall-props.ts', './lender-chute.ts', './materials.ts', './neighbours.ts', './shaders.ts']);
  expect(imports('src/front/graphics.ts')).toEqual([]);
  expect(imports('src/front/materials.ts')).toEqual(['./graphics.ts']);
  expect(imports('src/front/shaders.ts')).toEqual(['./boot.ts']);
  expect(imports('src/front/boot.ts')).toEqual([]);
  expect(imports('src/front/craft.ts')).toEqual(['./craft-jobs.ts']);
  expect(imports('src/front/craft-jobs.ts')).toEqual([]);
  expect(imports('src/front/hall-lender.ts')).toEqual(['./hall.ts', './lender-chute.ts', './lender-note.ts', './lender-screen.ts', './lender-sound.ts']);
  expect(imports('src/front/lender-screen.ts')).toEqual(['./hall.ts']);
  expect(imports('src/front/lender-note.ts')).toEqual(['./craft.ts', './craft-jobs.ts', './lender-sound.ts']);
  expect(imports('src/front/lender-sound.ts')).toEqual(['./medal-sound.ts']);
  expect(imports('src/front/medal-sound.ts')).toEqual(['./mint.ts']);
  expect(imports('src/front/mint.ts')).toEqual(['./craft.ts', './craft-jobs.ts']);
  expect(imports('src/front/lender-chute.ts')).toEqual([]);
  expect(imports('src/front/hall-props.ts')).toEqual(['./hall.ts']);
  expect(imports('src/front/pachi/chassis.ts')).toEqual([]);
  expect(imports('src/front/neighbours.ts')).toEqual(['./counter-data.ts']);
});

test('the figures on the neighbours are fixed, and differ from one to the next', () => {
  for (const type of ['normal', 'at', 'art'] as const) {
    expect(madeUpDays(type, 0)).toEqual(madeUpDays(type, 0));
    expect(madeUpDays(type, 0)[0].hits.length).not.toBe(madeUpDays(type, 1)[0].hits.length);
    for (const day of madeUpDays(type, 0)) expect(day.games).toBeGreaterThan(day.start);
  }
});

/** mean luminance around the machine, over directions spread evenly */
function brightness(room: T.Scene, n = 6000) {
  room.updateMatrixWorld();
  const ray = new T.Raycaster();
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    ray.set(new T.Vector3(0, 0, 0.02), new T.Vector3(r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)));
    const { color } = ((ray.intersectObjects(room.children, false)[0].object as T.Mesh).material as T.MeshBasicMaterial);
    sum += 0.2126 * color.r + 0.7152 * color.g + 0.0722 * color.b;
  }
  return sum / n;
}

test('every room the finishes reflect is equally bright on the whole, so that materials hold in all of them', () => {
  for (const [id, look] of Object.entries(HALL_LOOKS)) expect(brightness(hallScene(look, look.mirror.gain)) / 0.1629, id).toBeCloseTo(1, 1);
});
