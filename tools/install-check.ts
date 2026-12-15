/**
 * Checks the site as an installable app (docs/specs/ui.md): Chrome's own verdict on the manifest, the
 * guide in 設定, and the machine an app starts with. Needs a served build (`npm run build && npx wrangler dev`).
 *   CHROME=<chromium> node tools/install-check.ts [url]      default http://localhost:8787
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.argv[2] ?? 'http://localhost:8787';
await mkdir('out/app', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
};
const ready = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const machine = (p: Page) => p.evaluate(() => document.body.dataset.skin);
const SAFARI = 'AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.2';
const visit = async (path: string, o: { ua?: string; phone?: boolean; init?: () => void } = {}) => {
  const context = await browser.newContext({ viewport: o.phone ? { width: 390, height: 844 } : { width: 1366, height: 850 }, userAgent: o.ua, hasTouch: o.phone });
  await context.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  if (o.init) await context.addInitScript(o.init);
  const page = await context.newPage();
  await page.goto(`${base}/${path}`);
  await ready(page);
  return { page, context };
};
const settings = async (p: Page) => {
  await p.getByRole('button', { name: '設定' }).click();
  await p.getByRole('region', { name: '音' }).waitFor();
  return p.getByRole('region', { name: 'アプリとして使う' });
};

try {
  {
    const { page, context } = await visit('');
    const cdp = await context.newCDPSession(page);
    const m = await cdp.send('Page.getAppManifest');
    check('the manifest parses', !!m.data && !m.errors.length, m.errors);
    const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
    // a private window, which is what the check runs in, is never installable
    const errors = installabilityErrors.filter((e) => e.errorId !== 'in-incognito');
    check('Chrome finds nothing that prevents installing', !errors.length, errors);
    await context.close();
  }
  for (const [name, ua, phone, text] of [
    ['iPhone', `Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) ${SAFARI} Mobile/15E148 Safari/604.1`, true, 'ホーム画面に追加'],
    ['Mac Safari', `Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ${SAFARI} Safari/605.1.15`, false, 'Dockに追加'],
    ['other browsers', undefined, false, 'ブラウザのメニュー'],
  ] as const) {
    const { page, context } = await visit('', { ua, phone });
    const guide = await settings(page);
    await guide.scrollIntoViewIfNeeded();
    check(`${name}: 設定 says how to add the site`, (await guide.innerText()).includes(text), await guide.innerText());
    await page.waitForTimeout(400);
    await page.screenshot({ path: `out/app/guide-${name.replace(/ /g, '-')}.png` });
    await context.close();
  }
  {
    const { page, context } = await visit('');
    await page.evaluate(() => {
      const offer = Object.assign(new Event('beforeinstallprompt', { cancelable: true }), { prompt: async () => void ((window as unknown as { asked: number }).asked = 1) });
      window.dispatchEvent(offer);
      (window as unknown as { banner: boolean }).banner = !offer.defaultPrevented;
    });
    const guide = await settings(page);
    const button = guide.getByRole('button', { name: 'この端末に追加する' });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    check('Chrome\'s offer becomes a button of 44 px, not a banner', box!.height >= 44 && !(await page.evaluate(() => (window as unknown as { banner: boolean }).banner)), box);
    await page.screenshot({ path: 'out/app/guide-button.png' });
    await button.click();
    check('… which asks once', (await page.evaluate(() => (window as unknown as { asked?: number }).asked)) === 1 && !(await button.isVisible()));
    await context.close();
  }
  {
    const { page, context } = await visit('', { init: () => Object.defineProperty(navigator, 'standalone', { value: true }) });
    check('no guide when it runs as an app', (await (await settings(page)).count()) === 0);
    await context.close();
  }
  {
    // the machine played last: finish one game on #2, then come back
    const { page, context } = await visit('?m=m2&seed=31&wait=0');
    const second = await machine(page);
    await page.getByRole('button', { name: 'オート' }).click();
    await page.waitForFunction(() => localStorage.getItem('rs.last') !== null, undefined, { timeout: 60_000 });
    await page.goto(`${base}/`);
    await ready(page);
    const first = await machine(page);
    check('the plain URL still starts machine #1', first !== second, [first, second]);
    await page.goto(`${base}/?app=1`);
    await ready(page);
    check('the app starts the machine played last', (await machine(page)) === second, await machine(page));
    await page.getByRole('button', { name: '台を選ぶ' }).click();
    const pick = page.getByRole('complementary', { name: '台を選ぶ' });
    await pick.getByText('ラッキースワロー').click();
    await page.screenshot({ path: 'out/app/pick.png' });
    const go = pick.getByRole('button', { name: 'この機種に移る' });
    await Promise.all([page.waitForURL(/m=m1/), go.click()]);
    await ready(page);
    check('… and can move to machine #1 from there', (await machine(page)) === first, page.url());
    await context.close();
  }
  {
    // the real Screen Wake Lock, counted
    const { page, context } = await visit('?seed=31&wait=0', {
      init: () => {
        const locks: WakeLockSentinel[] = [];
        Object.assign(window, { held: () => locks.filter((l) => !l.released).length });
        const request = WakeLock.prototype.request;
        WakeLock.prototype.request = async function (type) {
          const lock = await request.call(this, type);
          locks.push(lock);
          return lock;
        };
      },
    });
    const held = (n: number) => page.waitForFunction((n) => (window as unknown as { held(): number }).held() === n, n, { timeout: 5000 }).then(() => true, () => false);
    const auto = page.getByRole('button', { name: 'オート' });
    check('the screen may turn off before auto play', await held(0));
    await auto.click();
    check('… stays on during it', await held(1));
    await auto.click();
    check('… and may turn off again after it', await held(0));
    await context.close();
  }
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
