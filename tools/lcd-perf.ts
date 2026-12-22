/**
 * Throughput of the machine #2 LCD alone (lcd-preview.html?perf): 600 frames, one sync at the end.
 *   node tools/lcd-perf.ts      on the GPU (tools/browser.ts); the result names the renderer that was used
 *   --m3 measures machine #3's LCD instead: its places, and the duel as the 2D fallback
 *   SCENE=title measures a full-screen announcement instead of the AT screen.
 */
import { devServer, launch } from './browser.ts';

const [server, browser] = await Promise.all([devServer(), launch()]);
try {
  const page = await browser.newPage();
  if (process.argv.includes('--m3')) {
    for (const [name, q] of [['street', ''], ['forest', ''], ['rush2', ''], ['battle1', ''], ['battle1', '&flat']]) {
      await page.goto(`${server.origin}/fox-preview.html?only=${q}`);
      await page.waitForFunction(() => '__ready' in window, undefined, { timeout: 60000 });
      const ms = await page.evaluate((n) => (window as unknown as { __time: (n: string) => Promise<number> }).__time(n), name);
      console.log(name + q, ms.toFixed(2), 'ms');
    }
  } else {
    await page.goto(`${server.origin}/lcd-preview.html?perf${process.env.SCENE ? '=' + process.env.SCENE : ''}${process.env.QUERY ? '&' + process.env.QUERY : ''}`);
    await page.waitForFunction(() => '__perf' in window, undefined, { timeout: 120000 });
    console.log(JSON.stringify(await page.evaluate(() => (window as unknown as { __perf: unknown }).__perf)));
  }
} finally {
  await browser.close();
  await server.close();
}
