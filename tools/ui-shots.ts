/**
 * Screenshots of the HTML UI around the cabinet, for before/after comparison (docs/specs/ui.md).
 * The play state is fixed: a saved session (seed 31, hidden setting, even hall) with 300 games of
 * fixed presses is put into localStorage, so the page restores the same state by replaying it.
 *
 *   npx vite --port 5197 --strictPort &
 *   CHROME=<chromium headless shell> node tools/ui-shots.ts <name> [--port 5197] [--legacy]
 *     [--sizes pc,phone,land,small] [--theme 0|1|2] [--only play,data] [--machines m1,m2,m3] [--soft]
 *
 * boxes.json lists where everything is: diff two runs to see whether the layout moved.
 * Writes out/ui/<name>/{m1,m2,m3}-{pc,phone}-<screen>.png. One page per machine and size: each
 * screen is opened by clicking the page's own controls and closed again with Escape; a screen
 * whose control is missing is skipped and listed. --legacy uses the old UI's controls (the
 * out/ui/before set was taken that way, with one fresh page per screen). Renders on the Mac's GPU
 * (about 60 fps); --soft uses the software renderer instead (about 4 fps, any machine).
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir, writeFile } from 'node:fs/promises';
import { machineVersion } from '../src/engine/save.ts';
import { makeM1 } from '../src/machines/m1.ts';
import { M1_PARAMS } from '../src/machines/m1-final.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';
import { makeM3Form } from '../src/machines/m3.ts';
import { M3 } from '../src/machines/m3-final.ts';

const VERSION: Record<string, string> = {
  m1: machineVersion('m1', makeM1(M1_PARAMS)),
  m2: machineVersion('m2', makeM2Form(M2), M2_SHOW),
  m3: machineVersion('m3', makeM3Form(M3)),
};

const name = process.argv[2] ?? 'current';
const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5197';
const legacy = process.argv.includes('--legacy');
const dir = `out/ui/${name}`;
await mkdir(dir, { recursive: true });
const GAMES = 300;
// every game: left, centre, right, each pressed at index 0 (the engine slides to a legal stop)
const LOG = '001020'.repeat(GAMES);
const opt = (k: string, d: string) => (process.argv.includes(k) ? process.argv[process.argv.indexOf(k) + 1] : d);
const ALL_SIZES: Record<string, { width: number; height: number }> = {
  pc: { width: 1366, height: 850 },
  phone: { width: 390, height: 844 },
  // a phone held sideways, and a small one
  land: { width: 844, height: 390 },
  small: { width: 667, height: 375 },
  tablet: { width: 768, height: 1024 },
  wide: { width: 1920, height: 1080 },
};
const sizes = opt('--sizes', 'pc,phone').split(',').map((k) => [k, ALL_SIZES[k]] as const);
const theme = opt('--theme', '0');
const machines = opt('--machines', 'm1,m2,m3').split(',');
const only = opt('--only', '').split(',').filter(Boolean);

/** a step: a CSS selector, or text:<visible text> for a button / tab / link with that text */
type Step = string;
interface Shot {
  id: string;
  open: Step[];
}
const LEGACY: Shot[] = [
  { id: 'play', open: [] },
  { id: 'data', open: ['#data-btn'] },
  { id: 'settings', open: ['#settings-btn'] },
  { id: 'about', open: ['#settings-btn', '#about-open'] },
  { id: 'answer', open: ['#data-btn', '#finish-btn'] },
  { id: 'tune', open: ['#tune-open'] },
];
const DATA = 'text:データ';
const CURRENT: Shot[] = [
  { id: 'play', open: [] },
  { id: 'data', open: [DATA, 'role=tab:推測'] },
  { id: 'ask', open: [DATA, 'role=tab:推測', 'text:答え合わせをする'] },
  { id: 'answer', open: [DATA, 'role=tab:推測', 'text:答え合わせをする', 'text:設定を見る'] },
  { id: 'hits', open: [DATA, 'role=tab:当たり'] },
  { id: 'pick', open: ['text:台を選ぶ'] },
  { id: 'settings', open: ['text:設定'] },
  { id: 'dev', open: ['text:設定', 'text:開発者向け'] },
  { id: 'about', open: ['text:設定', 'text:このサイトについて'] },
  { id: 'calib', open: ['text:設定', 'text:ずれを測って決める'] },
  { id: 'tune', open: ['text:設定', 'text:開発者向け', 'text:リールの動きを調整する'] },
  { id: 'full', open: ['text:視点', 'role=radio:全体'] },
  { id: 'counter', open: ['role=radio:台上'] },
  { id: 'aim', open: ['button[aria-label^="目押しの視点にする"]'] },
];

const locate = (page: Page, step: Step) => {
  if (step.startsWith('text:')) return page.getByRole('button', { name: step.slice(5), exact: true }).filter({ visible: true }).last();
  if (step.startsWith('role=tab:')) return page.getByRole('tab', { name: step.slice(9), exact: true });
  if (step.startsWith('role=radio:')) return page.getByRole('radio', { name: step.slice(11), exact: true });
  return page.locator(step).filter({ visible: true }).first();
};

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: process.argv.includes('--soft') ? ['--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const skipped: string[] = [];
/** position and size of everything the player reads or presses, to tell a change of looks from a change of layout */
const boxes: Record<string, string[]> = {};
const layoutBoxes = () =>
  [...document.querySelectorAll('#ui-root :is(button, input, select, nav, aside, header, h2, h3, dt, dd, th, td, label, p, canvas, [role=group])')].flatMap((e) => {
    const r = e.getBoundingClientRect();
    const name = e.getAttribute('aria-label') ?? (e.children.length ? '' : (e.textContent ?? '').trim().slice(0, 24));
    return r.width && r.height ? [`${e.tagName.toLowerCase()} ${name} ${[r.x, r.y, r.width, r.height].map(Math.round).join(' ')}`] : [];
  });
try {
  for (const m of machines) {
    for (const [size, viewport] of sizes) {
      const touch = size !== 'pc';
      const fresh = async (notice: boolean): Promise<Page> => {
        const page = await browser.newPage({ viewport, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
        page.setDefaultTimeout(120000);
        page.on('pageerror', (e) => console.error(m, size, e.message));
        await page.addInitScript(
          ({ m, log, notice, theme, ver }) => {
            if (sessionStorage.getItem('shot-init')) return;
            sessionStorage.setItem('shot-init', '1');
            localStorage.clear();
            if (!notice) localStorage.setItem('rs.notice', '1');
            localStorage.setItem(m === 'm1' ? 'rs.theme' : `rs.theme.${m}`, theme);
            localStorage.setItem(m === 'm1' ? 'rs.session' : `rs.session.${m}`, JSON.stringify({ v: 2, seed: 31, set: 0, hall: 'even', log, ver }));
          },
          { m, log: LOG, notice, theme, ver: VERSION[m] },
        );
        await page.goto(`http://localhost:${port}/?m=${m}&wait=0`);
        await page.waitForFunction(() => !document.getElementById('loading'));
        await page.waitForTimeout(800);
        return page;
      };
      if (!only.length || only.includes('notice')) {
        const first = await fresh(true);
        await first.screenshot({ path: `${dir}/${m}-${size}-notice.png` });
        await first.close();
      }
      let page = legacy ? null : await fresh(false);
      for (const s of (legacy ? LEGACY : CURRENT).filter((x) => !only.length || only.includes(x.id))) {
        if (legacy) page = await fresh(false);
        const p = page!;
        let ok = true;
        for (const step of s.open) {
          const el = locate(p, step);
          // screens load on first open: give the control a moment to appear
          await el.waitFor({ state: 'visible', timeout: 8000 }).catch(() => undefined);
          if (!(await el.count()) || !(await el.isVisible())) {
            ok = false;
            break;
          }
          await el.click();
          await p.waitForTimeout(350);
        }
        await p.waitForTimeout(400); // opening animations
        if (ok) {
          await p.screenshot({ path: `${dir}/${m}-${size}-${s.id}.png` });
          boxes[`${m}-${size}-${s.id}`] = await p.evaluate(layoutBoxes);
        }
        else skipped.push(`${m}-${size}-${s.id}`);
        if (legacy) {
          await p.close();
          continue;
        }
        // Escape closes a page, or goes back from one of the pages under 設定
        for (let k = 0; k < 2; k++) {
          await p.keyboard.press('Escape');
          await p.waitForTimeout(250);
        }
        await p.waitForTimeout(300);
      }
      await page?.close();
    }
  }
} finally {
  await browser.close();
}
await writeFile(`${dir}/boxes.json`, JSON.stringify(boxes, null, 1));
console.log(`saved to ${dir}${skipped.length ? `; skipped: ${skipped.join(', ')}` : ''}`);
