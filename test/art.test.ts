import { expect, test } from 'vitest';
import { M1_SYMBOLS } from '../src/front/symbols-m1.ts';
import { RUBY_SYMBOLS } from '../src/front/symbols-m2.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2 } from '../src/machines/m2-final.ts';

for (const [name, spec, art] of [
  ['m1', makeM1(M1_PARAMS), M1_SYMBOLS],
  ['m2', makeM2Form(M2), RUBY_SYMBOLS],
] as const) {
  test(name + ' has distinct self-contained artwork for every reel symbol', () => {
    expect(new Set(Object.keys(art))).toEqual(new Set(spec.reels.flat()));
    const images = Object.values(art);
    expect(new Set(images).size).toBe(images.length);
    for (const svg of images) {
      expect(svg.trim()).toMatch(/^<svg\b[\s\S]*<\/svg>$/);
      expect(svg).not.toMatch(/<image|<text|<script|\bhref=["'](?!#)/i);
      for (const [, id] of svg.matchAll(/url\(#([^)]+)\)/g)) expect(svg).toContain(`id="${id}"`);
    }
  });
}
