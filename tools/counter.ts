// Screenshot every data counter LCD page (counter-preview.html) into out/counter/<name>/.
// Needs `npm run dev -- --port 5194`; CHROME may point at a Chromium binary.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const dir = 'out/counter/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME });
if (!process.argv.includes('--cabinet')) try {
  const page = await browser.newPage({ viewport: { width: 1700, height: 1000 } });
  page.on('pageerror', console.error);
  page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
  await page.goto('http://localhost:5194/counter-preview.html');
  await page.waitForFunction(() => '__ready' in window, null, { timeout: 120000 });
  for (const c of await page.locator('canvas').all()) {
    const id = await c.getAttribute('id');
    await c.screenshot({ path: `${dir}/${id}.png` });
    console.log(`${dir}/${id}.png`);
  }
} finally {
  await browser.close();
}
else await browser.close();

// `node tools/counter.ts <name> --cabinet`: the real game page with the counter, in all three views,
// fresh and after a stretch of auto play (same URL as tools/cabinet.ts).
if (process.argv.includes('--cabinet')) {
  const b = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
  try {
    for (const m of ['m1', 'm2']) {
      const page = await b.newPage({ viewport: { width: 1366, height: 850 } });
      page.setDefaultTimeout(120000);
      page.on('pageerror', console.error);
      await page.addInitScript(() => localStorage.clear());
      await page.goto(`http://localhost:5194/?m=${m}&seed=31&set=6&wait=0`);
      await page.waitForSelector('#loading', { state: 'detached' });
      if (await page.isVisible('#notice-ok')) await page.click('#notice-ok');
      const shoot = async (tag: string) => {
        await page.getByRole('button', { name: '視点', exact: true }).click();
        for (const [v, name] of [['focus', '拡大'], ['full', '全体'], ['counter', '台上']]) {
          await page.getByRole('radio', { name, exact: true }).click();
          await page.waitForTimeout(400);
          await page.screenshot({ path: `${dir}/${m}-${tag}-${v}.png` });
        }
        await page.getByRole('radio', { name: '拡大', exact: true }).click();
        await page.getByRole('button', { name: '視点', exact: true }).click();
      };
      await shoot('fresh');
      await page.getByRole('button', { name: /^オート/ }).click();
      await page.waitForTimeout(Number(process.env.PLAY_MS ?? 45000));
      await page.getByRole('button', { name: /^オート/ }).click();
      await shoot('played');
      await page.keyboard.press('m');
      await page.keyboard.press('.');
      await page.keyboard.press('.');
      await page.keyboard.press('/');
      await page.getByRole('button', { name: '視点', exact: true }).click();
      await page.getByRole('radio', { name: '台上', exact: true }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${m}-days-counter.png` });
      await page.keyboard.press('c');
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${m}-call-counter.png` });
      await page.getByRole('button', { name: 'データ', exact: true }).click();
      await page.waitForTimeout(400);
      await page.screenshot({ path: `${dir}/${m}-data.png` });
      await page.close();
    }
  } finally {
    await b.close();
  }
}
