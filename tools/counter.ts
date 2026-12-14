// Screenshot every data counter LCD page (counter-preview.html) into out/counter/<name>/.
// Needs `npm run dev -- --port 5194`; CHROME may point at a Chromium binary.
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const dir = 'out/counter/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME });
try {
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
