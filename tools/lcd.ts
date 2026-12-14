/**
 * Screenshots of the machine #2 LCD (dev server on port 5195 by default):
 *   node tools/lcd.ts <name>            every state of lcd-preview.html → out/lcd/<name>/<state>.png
 *   node tools/lcd.ts <name> --cabinet  also the cabinet focus view of ?m=m2&seed=31&set=6&wait=0
 * Set CHROME to a Chromium binary. THEME=0..2 picks the colour scheme.
 */
import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const port = process.env.PORT ?? '5195';
const theme = Number(process.env.THEME ?? 0);
const dir = 'out/lcd/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.on('pageerror', console.error);
  await page.goto(`http://localhost:${port}/lcd-preview.html?theme=${theme}`);
  await page.waitForFunction(() => '__ready' in window, undefined, { timeout: 60000 });
  const shots = await page.evaluate(() =>
    [...document.querySelectorAll('figure')].map((f) => [(f as HTMLElement).dataset.name!, f.querySelector('canvas')!.toDataURL().split(',')[1]]),
  );
  for (const [name, png] of shots) await writeFile(`${dir}/${name}.png`, Buffer.from(png, 'base64'));
  console.log(`${shots.length} states → ${dir}`);
  if (process.argv.includes('--cabinet')) {
    const p = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    p.setDefaultTimeout(120000);
    await p.addInitScript((t) => localStorage.setItem('rs.theme.m2', String(t)), theme);
    await p.route('**/src/front/main.ts*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
      await route.fulfill({ response, body });
    });
    await p.goto(`http://localhost:${port}/?m=m2&seed=31&set=6&wait=0`);
    await p.waitForFunction(() => 'cab' in window);
    await p.addStyleTag({ content: '#view { top: 0; height: 100% }' });
    await p.waitForTimeout(500);
    const png = await p.evaluate(() => {
      const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
      cab.setView('focus');
      cab.renderer.render(cab.scene, cab.camera);
      return cab.renderer.domElement.toDataURL().split(',')[1];
    });
    await writeFile(`${dir}/cabinet-focus.png`, Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
}
