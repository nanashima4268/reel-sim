/**
 * Makes the app's icons from public/favicon.svg and the pictures shown when it is installed
 * (docs/specs/ui.md) → public/app/. Needs a server like tools/ui-shots.ts.
 *   CHROME=<chromium> node tools/app-assets.ts [--port 5197] [--icons]      --icons: icons only
 */
import { chromium } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5197';
const svg = await readFile('public/favicon.svg', 'utf8');
const bird = svg.match(/<path[^>]*\/>/)![0];
const ground = svg.match(/<rect[^>]*fill="(#\w+)"/)![1];
await mkdir('public/app', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });

/**
 * The bird reaches 1.23 from its middle (-0.125, 0). Android may cut a maskable icon to a circle of
 * 0.4 times its width, so that one is 3.2 wide. Only the plain icon has its own round corners.
 */
const icon = async (file: string, px: number, width: number, corner = 0) => {
  const page = await browser.newPage({ viewport: { width: px, height: px } });
  const x = -0.125 - width / 2;
  const y = -width / 2;
  await page.setContent(`<style>*{margin:0}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="${x} ${y} ${width} ${width}"><rect x="${x}" y="${y}" width="${width}" height="${width}" rx="${width * corner}" fill="${ground}"/>${bird}</svg>`);
  await page.screenshot({ path: `public/app/${file}.png`, omitBackground: true });
  await page.close();
};
for (const px of [192, 512]) {
  await icon(`icon-${px}`, px, 2.8, 0.2);
  await icon(`maskable-${px}`, px, 3.2);
}
await icon('apple-touch-icon', 180, 2.9);

if (!process.argv.includes('--icons')) {
  for (const [file, width, height, scale] of [['phone', 390, 844, 2], ['wide', 1366, 850, 1]] as const) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: scale });
    await page.addInitScript(() => localStorage.setItem('rs.notice', '1'));
    await page.goto(`http://localhost:${port}/?m=m1&seed=31`, { timeout: 60_000 });
    await page.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
    await page.waitForTimeout(2000);
    await page.screenshot({ path: `public/app/${file}.jpg`, type: 'jpeg', quality: 82 });
    await page.close();
  }
}
await browser.close();
