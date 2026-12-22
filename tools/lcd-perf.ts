/**
 * Throughput of the machine #2 LCD alone (lcd-preview.html?perf): 600 frames, one sync at the end.
 *   node tools/lcd-perf.ts      on the GPU (tools/browser.ts); the result names the renderer that was used
 *   SCENE=title measures a full-screen announcement instead of the AT screen.
 */
import { devServer, launch } from './browser.ts';

const [server, browser] = await Promise.all([devServer(), launch()]);
try {
  const page = await browser.newPage();
  await page.goto(`${server.origin}/lcd-preview.html?perf${process.env.SCENE ? '=' + process.env.SCENE : ''}${process.env.QUERY ? '&' + process.env.QUERY : ''}`);
  await page.waitForFunction(() => '__perf' in window, undefined, { timeout: 120000 });
  console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __perf: unknown }).__perf)));
} finally {
  await browser.close();
  await server.close();
}
