/**
 * Throughput of the machine #2 LCD alone (lcd-preview.html?perf): 600 frames, one sync at the end.
 *   node tools/lcd-perf.ts "<Chrome binary>" [chrome args…]   (dev server on port 5195, or PORT)
 *   SCENE=title measures a full-screen announcement instead of the AT screen.
 * For a GPU number on macOS: Chrome for Testing with --use-angle=metal --enable-gpu --ignore-gpu-blocklist.
 */
import { chromium } from '@playwright/test';

const [exe, ...args] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: exe, args });
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${process.env.PORT ?? '5195'}/lcd-preview.html?perf${process.env.SCENE ? '=' + process.env.SCENE : ''}`);
  await page.waitForFunction(() => '__perf' in window, undefined, { timeout: 120000 });
  console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __perf: unknown }).__perf)));
} finally {
  await browser.close();
}
