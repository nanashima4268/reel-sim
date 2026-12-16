/**
 * Saved sessions of another version in the browser (docs/specs/engine.md). Needs a dev server:
 *   CHROME=<chromium headless shell> node tools/save-check.ts [--port 5199]
 * Shots: out/save/*.png
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { M3 } from '../src/machines/m3-final.ts';
import { makeM3Form } from '../src/machines/m3.ts';
import { loadSession, machineVersion } from '../src/engine/save.ts';

const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5199';
await mkdir('out/save', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
let failed = 0;
const check = (name: string, ok: boolean, got?: unknown) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` (${JSON.stringify(got)})`}`);
};
const log = '0a1b2c'.repeat(40);
const sum = { games: 40, diff: -57, bb: 1, rb: 2, ats: 0 };
const base = { seed: 31, set: 4, hall: 'even', log };
try {
  for (const [name, key, save, continues] of [
    ['v1-m1', 'm1', { v: 1, ...base }, false],
    ['v1-m3', 'm3', { v: 1, ...base }, false],
    ['v2-current-m3', 'm3', { v: 2, ...base, ver: machineVersion('m3', makeM3Form(M3)), sum }, true],
    ['v2-old', 'm1', { v: 2, ...base, ver: '1-old', sum }, false],
    ['v1-m2', 'm2', { v: 1, ...base }, false],
    ['v2-old-phone', 'm3', { v: 2, ...base, ver: '1-old', sum }, false],
  ] as const) {
    const p = await browser.newPage({ viewport: name.endsWith('phone') ? { width: 390, height: 844 } : { width: 1200, height: 900 } });
    p.setDefaultTimeout(120_000);
    p.on('pageerror', (e) => check(`${name}: no page error`, false, e.message));
    const sk = key === 'm1' ? 'rs.session' : `rs.session.${key}`;
    await p.addInitScript(([sk, s]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rs.notice', '1');
      localStorage.setItem(sk, s);
    }, [sk, JSON.stringify(save)] as const);
    const open = async () => {
      await p.goto(`http://localhost:${port}/?m=${key}&wait=0`);
      await p.waitForFunction(() => !document.getElementById('loading'));
      await p.waitForTimeout(500);
    };
    const games = () => p.evaluate(() => (window as unknown as { __games: () => number }).__games());
    const hist = () => p.evaluate(() => JSON.parse(localStorage.getItem('rs.history') ?? '[]'));
    await open();
    await p.screenshot({ path: `out/save/${name}.png` });
    if (continues) {
      check(`${name}: continues at 40G without a notice`, (await games()) === 40 && (await p.locator('#notice').count()) === 0, await games());
    } else {
      check(`${name}: a new machine with a notice`, (await games()) === 0 && (await p.locator('#notice').count()) === 1, await games());
      const h = await hist();
      check(`${name}: the old result is in the history once`, h.length === 1 && h[0].games === 40 && h[0].setting === 4 && ('sum' in save ? h[0].diff === -57 : h[0].diff === undefined), h);
      const days = await p.evaluate((k) => JSON.parse(localStorage.getItem(`rs.counter.${k}`) ?? '{"days":[]}').days.length, key);
      check(`${name}: the counter's past days`, days === ('sum' in save ? 1 : 0), days);
      await p.keyboard.press('Space');
      check(`${name}: the notice closes by keyboard without starting a game`, (await p.locator('#notice').count()) === 0 && (await games()) === 0);
      await open();
      check(`${name}: no second notice after a reload`, (await p.locator('#notice').count()) === 0 && (await hist()).length === 1);
    }
    await p.keyboard.press('Space');
    await p.waitForTimeout(1200);
    const before = await games();
    for (const k of ['1', '2', '3']) {
      await p.keyboard.press(k);
      await p.waitForTimeout(700);
    }
    await p.waitForFunction((k) => (JSON.parse(localStorage.getItem(k) || '{"log":""}').log ?? '').length > 0, sk);
    await p.waitForFunction(([k, n]) => JSON.parse(localStorage.getItem(k as string)!).log.length / 6 === n, [sk, before] as const);
    const s = await p.evaluate((k) => JSON.parse(localStorage.getItem(k)!), sk);
    check(`${name}: the next save carries the version and totals`, s.v === 2 && loadSession(JSON.stringify(s), key, s.ver).state === 'ok' && s.ver !== '1-old' && s.sum.games === before, s);
    await open();
    check(`${name}: it continues after a reload`, (await games()) === before, await games());
    await p.close();
  }
} finally {
  await browser.close();
}
if (failed) process.exitCode = 1;
