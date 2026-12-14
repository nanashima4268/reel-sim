import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const dir = 'out/cabinet/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const m of ['m1', 'm2']) {
    const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    page.setDefaultTimeout(120000);
    page.on('pageerror', console.error);
    await page.route('**/src/front/main.ts*', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('requestAnimationFrame(loop)', 'void 0')
        .replace('cab.tick(t)', 'cab.tick(0)').replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
      await route.fulfill({ response, body });
    });
    await page.goto(`http://localhost:5193/?m=${m}&seed=31&set=6&wait=0`, { waitUntil: 'commit' });
    await page.waitForFunction(() => '__lcdCanvas' in window);
    for (const view of ['focus', 'full', 'side'] as const) {
      const png = await page.evaluate(view => {
        const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
        if (view === 'side') {
          cab.camera.position.x = 950;
          cab.camera.lookAt(0, -35, -80);
        } else cab.setView(view);
        cab.renderer.render(cab.scene, cab.camera);
        return cab.renderer.domElement.toDataURL().split(',')[1];
      }, view);
      await writeFile(`${dir}/${m}-${view}.png`, Buffer.from(png, 'base64'));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
