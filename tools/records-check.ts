/**
 * Carries records from one browser to another through 設定 → 記録の保存と移動 (docs/specs/ui.md).
 * Needs a served build (`npm run build && npx wrangler dev`).
 *   CHROME=<chromium> node tools/records-check.ts [url]      default http://localhost:8787
 */
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:8787';
await mkdir('out/app', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
};
const ready = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const visitor = async (phone = false) => {
  const c = await browser.newContext({ viewport: phone ? { width: 390, height: 844 } : { width: 1366, height: 850 }, hasTouch: phone, userAgent: phone ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2 Mobile/15E148 Safari/604.1' : undefined });
  await c.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  return c;
};
const open = async (c: BrowserContext, path: string) => {
  const p = await c.newPage();
  await p.goto(`${base}/${path}`);
  await ready(p);
  return p;
};
const page = async (p: Page) => {
  await p.getByRole('button', { name: '設定' }).click();
  await p.getByRole('button', { name: '記録の保存と移動' }).click();
  const at = p.getByRole('complementary', { name: '記録の保存と移動' });
  await at.getByRole('button', { name: 'ファイルに書き出す' }).waitFor();
  return at;
};
const saved = (p: Page, key = 'rs.session.m2') => p.evaluate((k) => localStorage.getItem(k), key);
const games = (p: Page) => p.evaluate(() => (window as unknown as { __games: () => number }).__games());
const play = async (p: Page, n: number) => {
  await p.getByRole('button', { name: 'オート' }).click();
  await p.waitForFunction((x) => (window as unknown as { __games: () => number }).__games() >= x, n, { timeout: 120_000 });
  await p.getByRole('button', { name: 'オート' }).click();
  await p.waitForTimeout(3000);
};

try {
  const a = await visitor();
  let p = await open(a, '?m=m2&wait=0');
  await play(p, 4);
  const session = await saved(p);
  // finished games: the one still spinning when the auto play stopped is not saved
  const count = (JSON.parse(session!) as { log: string }).log.length / 6;
  let at = await page(p);
  const [down] = await Promise.all([p.waitForEvent('download'), at.getByRole('button', { name: 'ファイルに書き出す' }).click()]);
  await down.saveAs('out/app/records.txt');
  const text = await readFile('out/app/records.txt', 'utf8');
  check('the file downloads under a dated name', /^kaido-yugi-\d{8}\.txt$/.test(down.suggestedFilename()), down.suggestedFilename());
  const { seed } = JSON.parse(session!) as { seed: number };
  check('neither the page nor the file shows the seed', !text.includes(String(seed)) && !(await at.innerText()).includes(String(seed)));
  await p.screenshot({ path: 'out/app/records-pc.png' });

  // --- another browser, where machine #1 has been played
  const b = await visitor(true);
  p = await open(b, '?m=m1&seed=31&wait=0');
  await play(p, 2);
  const other = await open(b, '?m=m1&wait=0');
  const before = await saved(p, 'rs.session');
  at = await page(p);
  const choose = (f: string) => at.locator('input[type=file]').setInputFiles(f);
  await writeFile('out/app/records-cut.txt', text.slice(0, -30));
  await choose('out/app/records-cut.txt');
  await at.getByRole('alert').waitFor();
  check('a damaged file is refused and changes nothing', (await at.getByRole('alert').innerText()).includes('正しくない') && (await saved(p, 'rs.session')) === before);
  await choose('package.json');
  await at.getByText('このサイトの記録のファイルではありません').waitFor();
  check('so is another file', (await saved(p, 'rs.session')) === before);
  await choose('out/app/records.txt');
  const sum = at.getByRole('group', { name: '読み込む記録' });
  await sum.waitFor();
  const told = await sum.innerText();
  check('tells what will replace what, without setting or seed', told.includes(`紅玉坑道：${count}G`) && told.includes('置き換わります') && !/設定\d|設定[：:]/.test(told) && !told.includes(String(seed)), told);
  await sum.scrollIntoViewIfNeeded();
  await p.screenshot({ path: 'out/app/records-phone.png' });
  await sum.getByRole('button', { name: 'やめる' }).click();
  check('やめる changes nothing', (await saved(p, 'rs.session')) === before && !(await sum.isVisible()));
  await choose('out/app/records.txt');
  await Promise.all([p.waitForURL(/m=m2/, { timeout: 30_000 }), sum.getByRole('button', { name: '置き換える' }).click()]);
  await ready(p);
  check('the machine goes on where it was', (await games(p)) === count && (await saved(p)) === session, [await games(p), count]);
  check('the records that were here are gone', !(await saved(p, 'rs.session')));
  await other.waitForTimeout(6000);
  await ready(other);
  check('another window starts again and does not save over them', (await games(other)) === 0 && (await saved(p)) === session && !(await saved(p, 'rs.session')), [await games(other), await saved(p, 'rs.session')]);

  // --- a phone's share sheet
  await p.evaluate(() => {
    const w = window as unknown as { shared: string };
    Object.assign(navigator, { canShare: () => true, share: async (d: { files: File[] }) => void (w.shared = `${d.files[0].name} ${d.files[0].type} ${(await d.files[0].text()).slice(0, 18)}`) });
  });
  at = await page(p);
  await at.getByRole('button', { name: 'ファイルに書き出す' }).click();
  await p.waitForFunction(() => 'shared' in window);
  const shared = await p.evaluate(() => (window as unknown as { shared: string }).shared);
  check('a phone gets its share sheet', /^kaido-yugi-\d{8}\.txt text\/plain reel-sim records 1$/.test(shared), shared);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
