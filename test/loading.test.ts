import { existsSync, statSync } from 'node:fs';
import { expect, test } from 'vitest';
import { MACHINES } from '../src/machines/registry.ts';
import { needs } from '../src/pwa/loading.ts';

test('each machine names itself and files that exist', () => {
  const all = needs((f) => statSync(`public/${f}`).size, [['assets/index.js', 1]], [['assets/medals-x.js', 1], ['assets/rapier-x.wasm', 1]]);
  expect(Object.keys(all)).toEqual(Object.keys(MACHINES));
  for (const [key, { name, files }] of Object.entries(all)) {
    expect(MACHINES[key].name).toContain(name);
    expect(name).not.toMatch(/号機/);
    expect(new Set(files.map(([url]) => url)).size).toBe(files.length);
    for (const [url, , , bytes] of files) expect(url.startsWith('assets/') || (existsSync(`public/${url}`) && bytes > 0), url).toBe(true);
  }
});

test('only the machines that pay medals out fetch the tray', () => {
  const tray = (key: string) => needs(() => 1, [['assets/index.js', 1]], [['assets/rapier-x.wasm', 1]])[key].files.some(([url]) => url.includes('rapier'));
  expect([tray('m1'), tray('m2'), tray('m3')]).toEqual([true, false, true]);
});
