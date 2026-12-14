import { chromium } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';

const portrait = process.argv.includes('--portrait');
const ui = process.argv.includes('--ui');
const theme = Number(process.env.THEME ?? 0);
const dir = 'out/cabinet/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
try {
  for (const m of ['m1', 'm2']) {
    const page = await browser.newPage({ viewport: portrait ? { width: 390, height: 844 } : ui ? { width: 1366, height: 850 } : { width: 800, height: 1000 } });
    page.setDefaultTimeout(120000);
    await page.addInitScript(theme => {
      localStorage.setItem('rs.theme', String(theme));
      localStorage.setItem('rs.theme.m2', String(theme));
    }, theme);
    page.on('pageerror', console.error);
    await page.route('**/src/front/main.ts*', async route => {
      const response = await route.fetch();
      const body = (await response.text()).replace('requestAnimationFrame(loop)', 'window.stepFrame = loop')
        .replace('cab.tick(t)', 'cab.tick(0)').replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
      await route.fulfill({ response, body });
    });
    await page.goto(`http://localhost:5193/?m=${m}&seed=31&set=6&wait=0`, { waitUntil: 'commit' });
    await page.waitForFunction(() => '__lcdCanvas' in window);
    if (!ui && !portrait) {
      // Compare only the cabinet, keeping the original 800 × 1000 render area.
      await page.addStyleTag({ content: '#view { top: 0; height: 100% }' });
    }
    if (ui) {
      await page.screenshot({ path: `${dir}/${m}-notice.png` });
      await page.click('#notice-ok');
      await page.screenshot({ path: `${dir}/${m}-play.png` });
      const click = (name: string) => page.getByRole('button', { name, exact: true }).click({ timeout: 10000 });
      await click('オート');
      await click('オート中');
      for (let i = 0; i < 3; i++) await page.locator('button[aria-label^="視点"]').click();
      await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      await click('データ');
      await page.getByRole('tab', { name: '台上' }).click();
      const keys = page.getByRole('group', { name: 'カウンター操作' });
      for (const name of ['メニュー', '次へ', '前へ', '決定', '戻る', '呼出', '呼出']) {
        await keys.getByRole('button', { name, exact: true }).click();
        await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      }
      await page.screenshot({ path: `${dir}/${m}-data.png` });
      await click('データを閉じる');
      await click('メニュー');
      await click('設定');
      await page.locator('#set-level').press('ArrowLeft', { timeout: 10000 });
      await page.screenshot({ path: `${dir}/${m}-settings.png` });
      await page.close();
      continue;
    }
    const firstBuild = process.argv.includes('--v1-camera');
    const originalCamera = process.argv.includes('--original-camera');
    for (const view of ['focus', 'full', 'side'] as const) {
      const png = await page.evaluate(({ view, originalCamera, firstBuild }) => {
        const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
        if (view !== 'side') cab.setView(view);
        if (firstBuild && view !== 'side') {
          const [w, h, cy] = view === 'full' ? [464, 960, -35] : cab.lcd ? [330, 600, 68] : [330, 340, -45];
          const d = Math.max(w / cab.camera.aspect, h) / (2 * Math.tan(cab.camera.fov * Math.PI / 360));
          cab.camera.position.set(0, cy + d * 0.12, d);
          cab.camera.lookAt(0, cy, 0);
        }
        if (view === 'full' && originalCamera) {
          // b2549a3 used a 930 mm vertical span at the 800 × 1000 reference viewport.
          const d = 465 / Math.tan(cab.camera.fov * Math.PI / 360);
          cab.camera.position.set(0, -35 + d * 0.12, d);
          cab.camera.lookAt(0, -35, 0);
        }
        if (view === 'side') {
          cab.camera.position.x = 950;
          cab.camera.lookAt(0, -35, -80);
        }
        cab.renderer.render(cab.scene, cab.camera);
        return cab.renderer.domElement.toDataURL().split(',')[1];
      }, { view, originalCamera, firstBuild });
      await writeFile(`${dir}/${m}-${view}.png`, Buffer.from(png, 'base64'));
    }
    if (portrait) {
      await page.click('#notice-ok');
      const points = await page.evaluate(() => {
        const { cab } = window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet };
        cab.setView('focus');
        cab.camera.updateMatrixWorld();
        const rect = cab.renderer.domElement.getBoundingClientRect();
        return [cab.betButton, cab.leverHit, ...cab.stopButtons].map(obj => {
          const p = obj.getWorldPosition(obj.position.clone()).project(cab.camera);
          return { x: rect.left + (p.x + 1) * rect.width / 2, y: rect.top + (1 - p.y) * rect.height / 2 };
        });
      });
      for (const [i, p] of points.entries()) {
        await page.mouse.click(p.x, p.y);
        if (i === 1) await page.waitForTimeout(1200);
      }
      await page.waitForTimeout(500);
      await page.evaluate(() => (window as unknown as { stepFrame(): void }).stepFrame());
      await page.waitForFunction(() => '__last' in window, undefined, { timeout: 5000 });
      console.log(m, await page.evaluate(() => (window as unknown as { __last: unknown }).__last));
    }
    await page.close();
  }
} finally {
  await browser.close();
}
