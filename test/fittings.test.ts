import { expect, test } from 'vitest';
import { MeshBasicMaterial } from 'three';
import { turned } from '../src/front/fittings.ts';

test('turned controls extend along the local press axis', () => {
  const { geometry } = turned([[17, 0], [17, 4], [14, 7], [0, 7.4]], new MeshBasicMaterial());
  geometry.computeBoundingBox();
  expect(geometry.boundingBox!.min.z).toBeCloseTo(0);
  expect(geometry.boundingBox!.max.z).toBeCloseTo(7.4);
  expect(geometry.boundingBox!.max.x).toBeCloseTo(17);
});
