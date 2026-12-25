/**
 * Measuring the timing on the loading screen (src/front/timing.ts, docs/specs/loading.md). Needs a served build:
 * `npm run build && npx wrangler dev`.
 *   node tools/timing-check.ts [url]      default http://localhost:8787; pictures in out/timing/
 */
import type { Page } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { launch } from './browser.ts';

const base = process.argv[2] ?? 'http://localhost:8787';
const out = `${process.env.OUT ?? 'out'}/timing`;
mkdirSync(out, { recursive: true });
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${String(got)}`}`);
};
const offer = (p: Page) => p.getByRole('button', { name: '待つ間に' });
const gone = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const loaded = (p: Page) => p.waitForFunction(() => document.querySelector('#loading p')?.textContent?.includes('準備ができました'), undefined, { timeout: 60_000 });
const kept = (p: Page) => p.evaluate(() => localStorage.getItem('rs.offset'));

/** a browser of its own each time: its shaders are not kept, as on a first visit */
async function visit(size: [number, number], path: string, before: Record<string, string>, act: (p: Page) => Promise<void>) {
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: size[0], height: size[1] } });
    await context.addInitScript((kv) => Object.entries(kv).forEach(([k, v]) => localStorage.getItem(k) ?? localStorage.setItem(k, v)), before);
    const page = await context.newPage();
    page.on('pageerror', (e) => check(`no error in ${path}`, false, e.message));
    await page.goto(`${base}/${path}`, { waitUntil: 'commit' });
    await act(page);
  } finally {
    await browser.close();
  }
}

/** presses Space `lateMs` after each beat, by the clock the page and this process share */
async function play(p: Page, lateMs: number, beats = 20) {
  const start = await p.evaluate(() => performance.timeOrigin + Number(document.querySelector('.strip span')!.getAnimations()[0].startTime) + 2.5 * 750);
  for (let k = 0; k < beats; k++) {
    await new Promise((r) => setTimeout(r, start + k * 750 + lateMs - performance.timeOrigin - performance.now()));
    void p.keyboard.press('Space');
  }
}

const measured = async (lateMs: number, size: [number, number], name: string) =>
  visit(size, '?m=m1&seed=31&set=6&wait=0', {}, async (p) => {
    await p.click('#notice-ok');
    await offer(p).waitFor();
    await p.screenshot({ path: `${out}/${name}-offer.png` });
    await offer(p).click();
    await p.screenshot({ path: `${out}/${name}-ready.png` });
    await p.getByRole('button', { name: 'ここを押すと' }).click();
    const seen = loaded(p).then(() => p.screenshot({ path: `${out}/${name}-waiting.png` }));
    await play(p, lateMs);
    const use = p.getByRole('button', { name: 'この値を使う' });
    await use.waitFor({ timeout: 10_000 });
    const text = (await p.locator('#timing [role=status]').textContent()) ?? '';
    const [, ms, spread] = /ずれ (-?\d+) ms（ばらつき ±(\d+)/.exec(text)!.map(Number);
    console.log(`     ${name}: pressed ${lateMs} ms late, measured ${ms} ±${spread}`);
    // and one frame, 17 ms at 60 Hz, for the way the line is drawn
    check(`${name}: the delay is found while the machine is built`, Math.abs(ms - lateMs - 17) <= 8, text);
    await seen;
    check(`${name}: the machine waits for the choice`, (await p.locator('#loading').count()) === 1);
    await p.screenshot({ path: `${out}/${name}-done.png` });
    await use.click();
    await gone(p);
    check(`${name}: the value is kept`, (await kept(p)) === String(ms), await kept(p));
    await p.getByRole('button', { name: '設定' }).click();
    check(`${name}: … and in use`, (await p.locator('#set-offset').inputValue()) === String(ms));
    await p.reload();
    await gone(p);
    check(`${name}: … also after a reload`, (await kept(p)) === String(ms));
  });

const results = await Promise.allSettled([
  measured(40, [390, 780], 'phone'),
  (async () => {
    await visit([844, 390], '?m=m2&seed=31&set=6', {}, async (p) => {
      await p.click('#notice-ok');
      await offer(p).click();
      await p.getByRole('button', { name: 'ここを押すと' }).click();
      await p.screenshot({ path: `${out}/side-running.png` });
      await loaded(p);
      await p.keyboard.press('Space');
      await p.getByRole('button', { name: 'やめる' }).click();
      await gone(p);
      check('giving up starts the machine and keeps nothing', (await kept(p)) === null, await kept(p));
    });
    await visit([1366, 850], '?m=m3&seed=31&set=6', {}, async (p) => {
      await p.click('#notice-ok');
      await offer(p).waitFor();
      await p.screenshot({ path: `${out}/desk-offer.png` });
      await gone(p);
      check('without opening it nothing waits', true);
    });
    for (const [name, path, before] of [
      ['a value is there already', '?m=m1&seed=31', { 'rs.notice': '1', 'rs.offset': '0' }],
      ['pachinko has nothing to stop', '?m=p1', { 'rs.notice': '1' }],
    ] as const)
      await visit([1366, 850], path, before, async (p) => {
        await p.evaluate(() => new MutationObserver(() => document.getElementById('timing') && (document.documentElement.dataset.offered = '1')).observe(document, { childList: true, subtree: true }));
        await gone(p);
        check(`no offer: ${name}`, !(await p.evaluate(() => document.documentElement.dataset.offered)));
      });
  })(),
]);
for (const r of results) if (r.status === 'rejected') check('runs to its end', false, r.reason);
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
