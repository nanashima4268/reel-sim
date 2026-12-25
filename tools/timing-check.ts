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
const pad = (p: Page) => p.getByRole('button', { name: 'ここを押すと始まります' });
const figure = (text: string | null) => /(-?\d+) msばらつき ±(\d+)/.exec(text ?? '')!.map(Number);
const later = async (p: Page, name: string) => {
  await p.waitForFunction(() => document.querySelector('#loading img')?.classList.contains('there'), undefined, { timeout: 20_000 });
  await p.waitForTimeout(500); // the picture fades in
  await p.screenshot({ path: `${out}/${name}.png` });
};
const gone = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const loaded = (p: Page) => p.waitForFunction(() => document.querySelector('#loading .what')?.textContent?.includes('準備ができました'), undefined, { timeout: 60_000 });
const kept = (p: Page) => p.evaluate(() => localStorage.getItem('rs.offset'));

/** a browser of its own each time: its shaders are not kept, as on a first visit */
async function visit(size: [number, number], path: string, before: Record<string, string>, act: (p: Page) => Promise<void>) {
  const browser = await launch();
  try {
    const context = await browser.newContext({ viewport: { width: size[0], height: size[1] }, hasTouch: size[0] < 840, isMobile: size[0] < 840 });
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
  const first = await p.evaluate(() => performance.timeOrigin + Number(document.querySelector('.strip span')!.getAnimations()[0].startTime) + 750 / 2);
  const start = first + 2 * 750; // the first beat
  for (let k = 0; k < beats; k++) {
    await new Promise((r) => setTimeout(r, start + k * 750 + lateMs - performance.timeOrigin - performance.now()));
    void p.keyboard.press('Space');
  }
}

/** starts the measuring, presses, and tells what was found */
async function measure(p: Page, lateMs: number, name: string) {
  await pad(p).click();
  await p.locator('.strip span').waitFor({ timeout: 15_000 });
  // the longest time without a frame: loading that goes on would hold them up
  await p.evaluate(() => {
    const w = window as unknown as { __gap: number };
    w.__gap = 0;
    let before = performance.now();
    const frame = (now: number) => {
      if (!document.querySelector('.strip span')) return;
      w.__gap = Math.max(w.__gap, now - before);
      before = now;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  });
  await play(p, lateMs);
  const gap = await p.evaluate(() => (window as unknown as { __gap: number }).__gap);
  check(`${name}: the frames go on meanwhile`, gap < 100, gap);
  await p.getByRole('heading', { name: '合わせました' }).waitFor({ timeout: 10_000 });
  const [, ms, spread] = figure(await p.locator('#timing .value').textContent());
  console.log(`     ${name}: pressed ${lateMs} ms late, measured ${ms} ±${spread}`);
  // and one frame, 17 ms at 60 Hz, for the way the line is drawn
  check(`${name}: the delay is found`, Math.abs(ms - lateMs - 17) <= 8, ms);
  await p.screenshot({ path: `${out}/${name}-done.png` });
  return ms;
}

const results = await Promise.allSettled([
  visit([390, 780], '?m=m1&seed=31&set=6&wait=0', {}, async (p) => {
    await later(p, 'phone-notice');
    await p.click('#notice-ok');
    await p.screenshot({ path: `${out}/phone-measure.png` });
    const ms = await measure(p, 40, 'phone');
    await gone(p);
    check('phone: then loading goes on and the machine starts by itself', true);
    check('phone: the value is kept', (await kept(p)) === String(ms), await kept(p));
    await p.getByRole('button', { name: '設定' }).click();
    check('phone: … and in use', (await p.locator('#set-offset').inputValue()) === String(ms));
    await p.reload();
    await gone(p);
    check('phone: … also after a reload', (await kept(p)) === String(ms));
  }),
  visit([1366, 850], '?m=m3&seed=31&set=6', {}, async (p) => {
    await p.click('#notice-ok');
    await later(p, 'desk-measure');
    await loaded(p);
    await measure(p, 0, 'desk');
    check('desk: a machine that is ready waits', (await p.locator('#loading').count()) === 1);
    await p.getByRole('button', { name: '打ち始める' }).click();
    await gone(p);
  }),
  (async () => {
    await visit([844, 390], '?m=m2&seed=31&set=6', {}, async (p) => {
      await later(p, 'side-notice');
      await p.keyboard.press('Space');
      check('the notice closes by its key', (await p.locator('#notice').count()) === 0);
      await p.screenshot({ path: `${out}/side-measure.png` });
      await p.keyboard.press('Space');
      await p.locator('.strip span').waitFor();
      await p.screenshot({ path: `${out}/side-running.png` });
      await p.getByRole('button', { name: '測らない' }).click();
      await p.getByRole('button', { name: '待つ間に' }).click();
      await loaded(p);
      await p.getByRole('button', { name: '測らずに始める' }).click();
      await gone(p);
      check('without measuring the machine starts and nothing is kept', (await kept(p)) === null, await kept(p));
    });
    await visit([1366, 850], '?m=p1', {}, async (p) => {
      await later(p, 'pachi-notice');
      check('pachinko tells its own keys', /ハンドル/.test((await p.locator('#notice').innerText()) ?? '') && !/レバー/.test(await p.locator('#notice').innerText()));
    });
    await visit([1366, 850], '?m=m3&seed=31&set=6', {}, async (p) => {
      await later(p, 'desk-notice');
      await gone(p);
      check('nothing waits while the notice is read', (await p.locator('#notice').count()) === 1);
      await p.screenshot({ path: `${out}/desk-notice-after.png` });
    });
    for (const [m, size] of [['m1', [1366, 850]], ['m2', [390, 780]], ['m3', [844, 390]], ['p1', [390, 780]]] as const)
      await visit([...size], `?m=${m}&seed=31`, { 'rs.notice': '1' }, (p) => later(p, `plain-${m}`));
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
