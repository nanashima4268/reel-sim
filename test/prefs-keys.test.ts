import { describe, expect, it } from 'vitest';
import { readPrefs, writePrefs } from '../src/ui/prefs-keys.ts';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => void m.set(k, v), m };
};

describe('preferences on the device (docs/specs/ui.md)', () => {
  it('reads values the old settings dialog wrote', () => {
    const s = mem({ 'rs.yen': '1', 'rs.lend': '50', 'rs.exch': '5', 'rs.offset': '35', 'rs.wait': '1000' });
    expect(readPrefs(s.get, new URLSearchParams())).toEqual({ yen: true, lend: 50, exch: 5, offset: 35, waitMs: 1000, fps: false, speed: 1, graphics: 'full' });
  });
  it('uses the old defaults on a fresh device', () => {
    expect(readPrefs(mem().get, new URLSearchParams())).toEqual({ yen: false, lend: 46, exch: 5.6, offset: 0, waitMs: 4100, fps: false, speed: 1, graphics: 'full' });
  });
  it('lets the URL win and clamps the wait to the rule', () => {
    const s = mem({ 'rs.wait': '500', 'rs.offset': '10' });
    expect(readPrefs(s.get, new URLSearchParams('wait=9&offset=-20'))).toMatchObject({ waitMs: 4100, offset: -20 });
    expect(readPrefs(s.get, new URLSearchParams('wait=0'))).toMatchObject({ waitMs: 0 });
  });
  it('writes the same keys and formats, cleaning bad numbers as before', () => {
    const s = mem();
    const out = writePrefs(s.set, { yen: false, lend: 0, exch: -1, offset: Number.NaN, waitMs: 2000, fps: true, speed: 0.75, graphics: 'light' });
    expect(out).toMatchObject({ lend: 46, exch: 0.1, offset: 0 });
    expect(Object.fromEntries(s.m)).toEqual({ 'rs.yen': '0', 'rs.lend': '46', 'rs.exch': '0.1', 'rs.offset': '0', 'rs.wait': '2000', 'rs.ui.fps': '1', 'rs.speed': '0.75', 'rs.graphics': 'light' });
    expect(readPrefs(s.get, new URLSearchParams())).toEqual({ ...out });
  });
  it('falls back to the rule speed for anything that is not offered', () => {
    expect(readPrefs(mem({ 'rs.speed': '3' }).get, new URLSearchParams()).speed).toBe(1);
    expect(readPrefs(mem({ 'rs.speed': '0.25' }).get, new URLSearchParams()).speed).toBe(0.25);
  });
  it('draws everything unless a lighter picture that exists was picked', () => {
    expect(readPrefs(mem({ 'rs.graphics': 'none' }).get, new URLSearchParams()).graphics).toBe('full');
    expect(readPrefs(mem({ 'rs.graphics': 'lightest' }).get, new URLSearchParams()).graphics).toBe('lightest');
  });
});
