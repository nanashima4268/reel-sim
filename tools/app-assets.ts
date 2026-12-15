/**
 * Makes the app's icons from public/favicon.svg, the pictures shown when it is installed, and the one
 * shown where its address is shared (docs/specs/ui.md) → public/app/. Needs a server like tools/ui-shots.ts.
 *   CHROME=<chromium> node tools/app-assets.ts [--port 5197] [--icons | --share]      only these; default: all
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

interface Cabinet {
  setInsets(...px: number[]): void;
  setFrame(view: string, frame: number[]): void;
  setView(view: string): void;
}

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
const only = (what: string) => process.argv.includes(what);
if (!only('--share')) {
  for (const px of [192, 512]) {
    await icon(`icon-${px}`, px, 2.8, 0.2);
    await icon(`maskable-${px}`, px, 3.2);
  }
  await icon('apple-touch-icon', 180, 2.9);
}

if (!only('--icons') && !only('--share')) {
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
if (!only('--icons')) {
  // the machines side by side, each from a picture of its own, and the name beside them
  const ready = (page: Page) => page.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
  const machines: string[] = [];
  for (const m of ['m1', 'm2', 'm3']) {
    const page = await browser.newPage({ viewport: { width: 316, height: 760 }, deviceScaleFactor: 2 });
    await page.addInitScript(() => localStorage.setItem('rs.notice', '1'));
    await page.goto(`http://localhost:${port}/?m=${m}&seed=31`, { timeout: 60_000 });
    await ready(page);
    await page.addStyleTag({ content: 'body > :not(#view) { visibility: hidden !important }' });
    await page.waitForTimeout(1500);
    await page.evaluate(() => {
      const { __cab: cab } = window as unknown as { __cab: Cabinet };
      cab.setInsets(0, 0, 0, 0);
      cab.setFrame('full', [470, 960, 0]);
      cab.setView('full');
    });
    await page.waitForTimeout(800);
    machines.push((await page.screenshot()).toString('base64'));
    await page.close();
  }
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.goto(`http://localhost:${port}/404.html`); // same origin as the typeface
  await page.setContent(`<style>
    @font-face { font-family: Name; src: url(/type/bizudpgothic.woff2) }
    * { margin: 0 }
    body { display: flex; height: 630px; overflow: hidden; background: #1c2024; color: #e8ecef; font-family: Name }
    div { width: 252px; display: flex; flex-direction: row-reverse; align-items: center; justify-content: center; gap: 20px }
    h1, p { writing-mode: vertical-rl; font-weight: 400; line-height: 1 }
    h1 { font-size: 80px }
    p { font-size: 32px; letter-spacing: .06em }
    span { text-combine-upright: all }
    img { width: 316px; height: 760px; margin-top: -57px }
  </style><div><h1>回胴模擬遊技台</h1><p>ブラウザで遊べる<span>3D</span>スロット</p></div>${machines.map((m) => `<img src="data:image/png;base64,${m}">`).join('')}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 'public/app/share.jpg', type: 'jpeg', quality: 85 });
}
await browser.close();
