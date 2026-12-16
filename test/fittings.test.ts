import { expect, test } from 'vitest';
import { MeshBasicMaterial } from 'three';
import { ART_CHASSIS, PANEL_CHASSIS } from '../src/front/chassis.ts';
import { moulding, turned } from '../src/front/fittings.ts';

test.each([['panel', PANEL_CHASSIS], ['art', ART_CHASSIS]] as const)('%s: mirroring a door moulding keeps the front faces pointing towards the player', (_, { stations }) => {
  const section = [[0, 0], [1, 0], [1, -10], [0, -10]];
  const right = moulding(1, section, stations);
  const left = moulding(-1, section, stations);
  for (const g of [right, left]) {
    const normals = g.getAttribute('normal');
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      expect(Math.hypot(normals.getX(i), normals.getY(i), normals.getZ(i))).toBeCloseTo(1);
      if (i < p.count / section.length) expect(normals.getZ(i)).toBeGreaterThan(0);
    }
    g.computeBoundingBox();
  }
  expect(right.boundingBox!.max.x).toBe(-left.boundingBox!.min.x);
  expect(right.boundingBox!.min.x).toBe(168);
});

test('turned controls extend along the local press axis', () => {
  const { geometry } = turned([[17, 0], [17, 4], [14, 7], [0, 7.4]], new MeshBasicMaterial());
  geometry.computeBoundingBox();
  expect(geometry.boundingBox!.min.z).toBeCloseTo(0);
  expect(geometry.boundingBox!.max.z).toBeCloseTo(7.4);
  expect(geometry.boundingBox!.max.x).toBeCloseTo(17);
});
