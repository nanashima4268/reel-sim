import { existsSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { firstMachine, installWay, nameMachine } from '../src/ui/install.ts';

const known = (k: string) => ['m1', 'm2', 'm3'].includes(k);
const start = (query: string, last: string | null) => firstMachine(new URLSearchParams(query), last, known);

it('starts with the last machine only as an app, and never over the URL', () => {
  expect(start('', 'm2')).toBe('m1');
  expect(start('app=1', 'm2')).toBe('m2');
  expect(start('app=1&m=m3', 'm2')).toBe('m3');
  expect(start('app=1', null)).toBe('m1');
  expect(start('app=1', 'gone')).toBe('m1');
  expect(start('m=gone', 'm2')).toBe('m1');
});

it('can move to machine #1 in the app although another one was played last', () => {
  const app = new URLSearchParams('app=1&m=m2');
  nameMachine(app, 'm1');
  expect(firstMachine(app, 'm2', known)).toBe('m1');
  const web = new URLSearchParams('m=m2');
  nameMachine(web, 'm1');
  expect(web.toString()).toBe('');
});

it('tells the ways to add the site apart', () => {
  const safari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15';
  expect(installWay(safari, 0)).toBe('mac');
  expect(installWay(safari, 5)).toBe('ios');
  expect(installWay(safari.replace('Macintosh', 'iPhone').replace('Version', 'CriOS'), 5)).toBe('ios');
  expect(installWay('Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36', 5)).toBe('menu');
});

it('the manifest names files that exist in the size they claim', () => {
  const m = JSON.parse(readFileSync('public/manifest.webmanifest', 'utf8'));
  for (const i of [...m.icons, ...m.screenshots]) {
    expect(existsSync(`public${i.src}`), i.src).toBe(true);
    if (i.type !== 'image/png') continue;
    const png = readFileSync(`public${i.src}`);
    expect(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, i.src).toBe(i.sizes);
  }
});
