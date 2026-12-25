/**
 * What a player sees when a file of the build is missing, as happens when a new version is published
 * while a page is open (docs/specs/ui.md). Needs a served build: `npm run build && npx wrangler dev`.
 *   node tools/load-check.ts [url]      default http://localhost:8787
 */
import type { Page } from '@playwright/test';
import { launch } from './browser.ts';
import { HALL } from '../src/machines/registry.ts';

const base = process.argv[2] ?? 'http://localhost:8787';
const browser = await launch();
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${String(got)}`}`);
};
/** a fresh visitor for whom the files matching `missing` answer 404; counts how often the page loads */
const visit = async (path: string, missing?: RegExp) => {
  const context = await browser.newContext({ viewport: { width: 1366, height: 850 } });
  await context.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  // whether the cabinet could be seen in any frame before it was ready
  await context.addInitScript(() => {
    const look = () => {
      const view = document.getElementById('view');
      if (view && !document.getElementById('loading')) return;
      if (view && getComputedStyle(view).visibility !== 'hidden') document.documentElement.dataset.early = '1';
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  const page = await context.newPage();
  const seen = { loads: 0, errors: [] as string[], files: new Set<string>(), unused: [] as string[] };
  page.on('framenavigated', () => seen.loads++);
  page.on('console', (m) => /preloaded using link preload but not used/.test(m.text()) && seen.unused.push(m.text().split(' ')[2]));
  page.on('pageerror', (e) => seen.errors.push(e.message));
  page.on('response', (r) => r.ok() && seen.files.add(new URL(r.url()).pathname));
  if (missing) await page.route(missing, (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto(`${base}/${path}`);
  return { page, seen, close: () => context.close() };
};
const ready = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const again = (p: Page) => p.getByRole('button', { name: 'もう一度読み込む' });

try {
  for (const m of HALL) {
    const v = await visit(`?m=${m}&seed=31&set=6&wait=0`);
    await ready(v.page);
    check(`${m} starts, in one load and without errors`, v.seen.loads === 1 && !v.seen.errors.length, [v.seen.loads, ...v.seen.errors]);
    check(`${m}: the cabinet stays hidden until it is ready`, !(await v.page.evaluate(() => document.documentElement.dataset.early)));
    // src/pwa/loading.ts names what this machine needs: nothing may be missing there, or be fetched for nothing
    const said = await v.page.evaluate(() => eval('loading.needs[loading.machine].files') as [string][]);
    const early = new Set(said.map(([url]) => `/${url}`));
    const late = await v.page.evaluate(() => performance.getEntriesByType('resource').filter((r) => r.startTime < performance.getEntriesByName('load:prepare')[0].startTime).map((r) => new URL(r.name).pathname));
    const missed = late.filter((f) => /^\/(type|fonts|lcd|panels|assets)\//.test(f) && !/worker-|\.css$|sounds/.test(f) && !early.has(f));
    check(`${m}: everything it needs is asked for at once`, !missed.length, missed);
    await v.page.waitForTimeout(6000); // Chrome complains some seconds after the page has loaded
    check(`${m}: … and nothing else`, !v.seen.unused.length, v.seen.unused);
    await v.close();
  }
  for (const [name, file] of [['entry script', /assets\/index-.*\.js/], ['page of the slot machines', /assets\/slot-.*\.js/], ['library', /assets\/three-.*\.js/], ['style sheet', /assets\/index-.*\.css/], ['script loaded while starting', /assets\/medals-.*\.js/], ['physics', /assets\/rapier-.*\.wasm/]] as const) {
    const v = await visit('?m=m1&seed=31', file);
    await again(v.page).waitFor({ timeout: 60_000 });
    await v.page.waitForTimeout(2000);
    check(`missing ${name}: one reload, then a button`, v.seen.loads === 2 && (await again(v.page).isVisible()), v.seen.loads);
    await v.page.screenshot({ path: `${process.env.OUT ?? 'out'}/load-failed.png` });
    await v.page.unroute(file);
    await again(v.page).click();
    await ready(v.page);
    check('… which starts the machine once the file is back', true);
    check('… and a later failure may reload again', (await v.page.evaluate(() => sessionStorage.getItem('rs.reloaded'))) === null);
    await v.close();
  }
  {
    const v = await visit('?m=m1&seed=31', /assets\/Settings-.*\.js/);
    await ready(v.page);
    await v.page.getByRole('button', { name: '設定' }).click();
    const told = v.page.getByRole('alert');
    await told.waitFor();
    check('missing page: says so and does not reload', v.seen.loads === 1 && (await v.page.getByRole('button', { name: '読み直す' }).isVisible()), v.seen.loads);
    await v.page.screenshot({ path: `${process.env.OUT ?? 'out'}/load-page-missing.png` });
    await v.page.getByRole('button', { name: 'データ', exact: true }).click();
    await v.page.getByRole('tab', { name: '推測' }).waitFor();
    check('… and the other pages still open', !(await told.isVisible()));
    await v.close();
  }
  {
    const v = await visit('?m=m1&seed=31');
    await ready(v.page);
    await v.page.waitForFunction(() => performance.getEntriesByType('resource').some((r) => /Tune-/.test(r.name)), undefined, { timeout: 15_000 });
    await v.page.waitForTimeout(1000);
    await v.page.route(/assets\//, (r) => r.fulfill({ status: 404, body: '' }));
    await v.page.getByRole('button', { name: '設定' }).click();
    await v.page.waitForTimeout(800);
    check('pages fetched after the start open although their files are gone', !(await v.page.getByRole('alert').isVisible()) && (await v.page.getByRole('complementary', { name: '設定' }).getByText('音').count()) > 0);
    await v.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
