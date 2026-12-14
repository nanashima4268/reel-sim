/**
 * Screenshots of the HTML UI around the cabinet, for before/after comparison (docs/ui/PLAN.md).
 * The play state is fixed: a saved session (seed 31, hidden setting, even hall) with 300 games of
 * fixed presses is put into localStorage, so the page restores the same state by replaying it.
 *
 *   npx vite --port 5197 --strictPort &
 *   CHROME=<chromium headless shell> node tools/ui-shots.ts <name> [--port 5197]
 *
 * Writes out/ui/<name>/{m1,m2}-{pc,phone}-<screen>.png. Screens are opened by clicking the
 * page's own controls; a screen whose control is missing is skipped and listed.
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const name = process.argv[2] ?? 'current';
const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5197';
const dir = `out/ui/${name}`;
await mkdir(dir, { recursive: true });
const GAMES = 300;
// every game: left, centre, right, each pressed at index 0 (the engine slides to a legal stop)
const LOG = '001020'.repeat(GAMES);
const sizes = { pc: { width: 1366, height: 850 }, phone: { width: 390, height: 844 } } as const;

/** a screen: how to open it from the play state (selectors are tried in order) */
interface Shot {
  id: string;
  open: string[];
}
const SHOTS: Shot[] = [
  { id: 'play', open: [] },
  { id: 'data', open: ['#data-btn'] },
  { id: 'settings', open: ['#settings-btn'] },
  { id: 'about', open: ['#settings-btn', '#about-open'] },
  { id: 'answer', open: ['#data-btn', '#finish-btn'] },
  { id: 'tune', open: ['#tune-open'] },
];

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--enable-unsafe-swiftshader'] });
const skipped: string[] = [];
try {
  for (const m of ['m1', 'm2']) {
    for (const [size, viewport] of Object.entries(sizes)) {
      const fresh = async (notice: boolean): Promise<Page> => {
        const page = await browser.newPage({ viewport, deviceScaleFactor: size === 'phone' ? 2 : 1, hasTouch: size === 'phone', isMobile: size === 'phone' });
        page.setDefaultTimeout(120000);
        page.on('pageerror', (e) => console.error(m, size, e.message));
        await page.addInitScript(
          ({ m, log, notice }) => {
            localStorage.clear();
            if (!notice) localStorage.setItem('rs.notice', '1');
            localStorage.setItem(m === 'm1' ? 'rs.session' : `rs.session.${m}`, JSON.stringify({ v: 1, seed: 31, set: 0, hall: 'even', log }));
          },
          { m, log: LOG, notice },
        );
        await page.goto(`http://localhost:${port}/?m=${m}&wait=0`);
        await page.waitForFunction(() => !document.getElementById('loading'));
        await page.waitForTimeout(800);
        return page;
      };
      const first = await fresh(true);
      await first.screenshot({ path: `${dir}/${m}-${size}-notice.png` });
      await first.close();
      for (const s of SHOTS) {
        const page = await fresh(false);
        let ok = true;
        for (const sel of s.open) {
          const el = await page.$(sel);
          if (!el || !(await el.isVisible())) {
            ok = false;
            break;
          }
          await el.click();
          await page.waitForTimeout(300);
        }
        if (ok) await page.screenshot({ path: `${dir}/${m}-${size}-${s.id}.png` });
        else skipped.push(`${m}-${size}-${s.id}`);
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`saved to ${dir}${skipped.length ? `; skipped: ${skipped.join(', ')}` : ''}`);
