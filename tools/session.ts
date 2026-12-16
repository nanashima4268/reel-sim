/**
 * Checks machine #2 in the browser (dev server on PORT, default 5198):
 *   node tools/session.ts
 * For several AT ends, a session is restored up to the game before the end, that game is played by
 * keyboard, and the page is reloaded. The data screen and the LCD state before and after the reload
 * must match. Shots: out/session/<n>-<id>-{result,end,reload}.png. Set CHROME to a Chromium binary.
 */
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { AtController } from '../src/engine/at.ts';
import { ORDERS } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { machineVersion } from '../src/engine/save.ts';
import { Director } from '../src/engine/show.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';

/** the press log up to the game before the first AT end */
function beforeEnd(seed: number, setting: number): { log: string; games: number; screen: string } {
  const cm = new CompiledMachine(makeM2Form(M2));
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const m = new Machine(cm, setting, new Rng(seed));
  const at = new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0));
  const dir = new Director(M2_SHOW, setting, (seed ^ 0x0f0f0f0f) >>> 0);
  const prng = new Rng(99);
  let log = '';
  for (let g = 0; ; g++) {
    const before = log;
    const b = m.begin();
    const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
    dir.lever(at, tag, b.mode, at.peek(b.entry, b.mode));
    const nav = at.nav(b.entry, b.mode);
    for (const r of nav ? ORDERS[nav[0]] : ORDERS[0]) {
      const i = prng.int(cm.reels.n);
      m.stopReel(r, i);
      log += r.toString(36) + i.toString(36);
    }
    const res = m.finish();
    const { screen } = dir.after(at, tag, at.after(res), res.mode);
    if (screen) return { log: before, games: g, screen };
  }
}

const version = machineVersion('m2', makeM2Form(M2), M2_SHOW);
const port = process.env.PORT ?? '5198';
const dir = 'out/session';
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
try {
  for (const [n, seed] of [31, 8, 52].entries()) {
    const setting = 5;
    const { log, games, screen } = beforeEnd(seed, setting);
    const p = await browser.newPage({ viewport: { width: 1200, height: 1000 } });
    p.setDefaultTimeout(120_000);
    p.on('pageerror', (e) => (bad++, console.error('page error', e.message)));
    p.on('console', (m) => m.type() === 'error' && (bad++, console.error('console', m.text())));
    await p.addInitScript(([seed, set, log, ver]) => {
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem('rs.notice', '1');
      localStorage.setItem('rs.session.m2', JSON.stringify({ v: 2, seed, set, hall: 'even', log, ver }));
    }, [seed, setting + 1, log, version] as const);
    type W = { __lcdView: { nav: number[] | null; stage: unknown; end: unknown } };
    const saved = () => p.evaluate(() => JSON.parse(localStorage.getItem('rs.session.m2')!).log.length / 6);
    const open = async () => {
      await p.goto(`http://localhost:${port}/?m=m2&wait=0`);
      await p.waitForFunction(() => '__lcdView' in window);
      await p.waitForTimeout(1500);
    };
    const facts = async () => {
      const lcd = await p.evaluate(() => {
        const v = (window as unknown as W).__lcdView;
        return JSON.stringify({ stage: v.stage, end: v.end });
      });
      await p.getByRole('button', { name: 'データ', exact: true }).click();
      const panel = p.locator('aside[aria-label="データ"]');
      await panel.getByRole('tab').first().waitFor();
      const text: string[] = [];
      for (const tab of await panel.getByRole('tab').all()) {
        await tab.click();
        text.push(await panel.innerText());
      }
      if (!text.length) text.push(await panel.innerText());
      await p.getByRole('button', { name: 'データを閉じる' }).click();
      return { lcd, text: text.join('\n---\n') };
    };
    await open();
    await p.keyboard.press('Space');
    await p.waitForTimeout(1500);
    const nav = await p.evaluate(() => (window as unknown as W).__lcdView.nav);
    for (const r of nav ? [0, 1, 2].sort((a, b) => nav[a] - nav[b]) : [0, 1, 2]) {
      await p.keyboard.press(String(r + 1));
      await p.waitForTimeout(500);
    }
    await p.waitForFunction((g) => JSON.parse(localStorage.getItem('rs.session.m2')!).log.length / 6 === g, games + 1);
    await p.screenshot({ path: `${dir}/${n}-${screen}-result.png` });
    await p.waitForTimeout(7000);
    await p.screenshot({ path: `${dir}/${n}-${screen}-end.png` });
    const a = await facts();
    await open();
    await p.screenshot({ path: `${dir}/${n}-${screen}-reload.png` });
    const b = await facts();
    const same = a.lcd === b.lcd && a.text === b.text;
    if (!same) bad++;
    console.log(`seed ${seed}: ${await saved()}G, end screen expected ${screen}, shown ${a.lcd}; reload ${same ? 'matches' : 'DIFFERS'}`);
    if (!same) console.log(a.lcd, '\n', b.lcd, '\n', a.text, '\n=====\n', b.text);
    else if (n === 0) console.log(a.text);
    await p.close();
  }
} finally {
  await browser.close();
}
if (bad) process.exitCode = 1;
