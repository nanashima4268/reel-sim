import { expect, it } from 'vitest';
import { safariPlatform, slowSamples } from '../src/ui/safari-fps.ts';

it('identifies Safari including iPads using a Mac user agent', () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  expect(safariPlatform(safari, 0)).toBe('mac');
  expect(safariPlatform(safari, 5)).toBe('mobile');
  expect(safariPlatform(safari.replace('Macintosh','iPhone'), 1)).toBe('mobile');
  for (const browser of ['CriOS', 'FxiOS', 'EdgiOS', 'Chrome', 'Chromium']) {
    expect(safariPlatform(safari.replace('Version', browser), 5)).toBeNull();
  }
  expect(safariPlatform(safari.split(' Version')[0], 1)).toBeNull();
});

it('requires consecutive slow samples and resets on a stall or recovery', () => {
  let count = 0;
  for (let i = 1; i <= 6; i++) {
    count = slowSamples(count, 60, 1016);
    expect(count).toBe(Math.min(i, 5));
  }
  for (const n of [110, 119, 120, 144]) expect(slowSamples(5, n, 1001)).toBe(0);
  expect(slowSamples(4, 30, 5000)).toBe(0);
});
