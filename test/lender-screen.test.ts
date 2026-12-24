import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { atRest, type LenderPage, type LenderView, panelKeys, SCREEN } from '../src/front/lender-screen.ts';

const PAGES: LenderPage[] = ['home', 'menu', 'loans', 'light', 'guide'];
const STATES: LenderView['state'][] = ['ready', 'note', 'lend', 'card'];

test('the keys of every page lie inside the panel, above the running line, and never over each other', () => {
  for (const medals of [true, false]) for (const page of PAGES) {
    const keys = panelKeys(medals, { ...atRest(46), page });
    expect(new Set(keys.map((k) => k.key)).size).toBe(keys.length);
    for (const [i, a] of keys.entries()) {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.w).toBeLessThanOrEqual(SCREEN.w);
      expect(a.y + a.h).toBeLessThanOrEqual(SCREEN.tickerY);
      for (const b of keys.slice(i + 1)) expect(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, `${page} ${a.key} ${b.key}`).toBe(true);
    }
  }
});

test('no page is a dead end, and only the call works while the unit is busy', () => {
  for (const medals of [true, false]) {
    for (const page of PAGES.slice(1)) expect(panelKeys(medals, { ...atRest(46), page }).some((k) => k.key === 'home')).toBe(true);
    for (const state of STATES.slice(1)) {
      const on = panelKeys(medals, { ...atRest(46), balance: 1000, state }).filter((k) => k.on);
      expect(on.map((k) => k.key)).toEqual(['call']);
    }
    const back = (balance: number) => panelKeys(medals, { ...atRest(46), balance }).find((k) => k.key === 'back')!.on;
    expect([back(0), back(1000)]).toEqual([false, true]);
  }
});

test('the type holds every letter that the panel and the unit write (tools/lender-fonts.py)', () => {
  const has = new Set(readFileSync('tools/lender-chars.txt', 'utf8'));
  const said = ['lender-screen', 'hall-lender'].flatMap((f) => [...readFileSync(`src/front/${f}.ts`, 'utf8').matchAll(/'([^'\n]*)'|`([^`]*)`/g)].map((m) => m[1] ?? m[2])).join('');
  expect([...new Set(said)].filter((c) => c > '~' && !has.has(c))).toEqual([]);
});
