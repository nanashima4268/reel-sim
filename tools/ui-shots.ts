/**
 * Screenshots of the HTML UI around the cabinet, for before/after comparison (docs/ui/PLAN.md).
 * The play state is fixed: a saved session (seed 31, hidden setting, even hall) with 300 games of
 * fixed presses is put into localStorage, so the page restores the same state by replaying it.
 *
 *   npx vite --port 5197 --strictPort &
 *   CHROME=<chromium headless shell> node tools/ui-shots.ts <name> [--port 5197] [--legacy]
 *     [--sizes pc,phone,land,small] [--theme 0|1|2] [--only play,data] [--soft]
 *
 * Writes out/ui/<name>/{m1,m2}-{pc,phone}-<screen>.png. One page per machine and size: each
 * screen is opened by clicking the page's own controls and closed again with Escape; a screen
 * whose control is missing is skipped and listed. --legacy uses the old UI's controls (the
 * out/ui/before set was taken that way, with one fresh page per screen). Renders on the Mac's GPU
 * (about 60 fps); --soft uses the software renderer instead (about 4 fps, any machine).
 */
import { chromium, type Page } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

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
};
const sizes = opt('--sizes', 'pc,phone').split(',').map((k) => [k, ALL_SIZES[k]] as const);
const theme = opt('--theme', '0');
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
const MENU = 'button[aria-label="メニュー"]';
const CURRENT: Shot[] = [
  { id: 'play', open: [] },
  { id: 'menu', open: [MENU] },
  { id: 'data', open: ['text:データ', 'role=tab:台上'] },
  { id: 'data-roles', open: ['text:データ', 'role=tab:小役'] },
  { id: 'data-estimate', open: ['text:データ', 'role=tab:推測'] },
  { id: 'data-history', open: ['text:データ', 'role=tab:履歴'] },
  { id: 'answer-confirm', open: ['text:データ', 'role=tab:推測', 'text:終了して答え合わせ'] },
  { id: 'answer', open: ['text:データ', 'role=tab:推測', 'text:終了して答え合わせ', 'text:設定を見る'] },
  { id: 'pick', open: [MENU, 'text:台を選ぶ'] },
  { id: 'settings', open: [MENU, 'text:設定'] },
  { id: 'settings-dev', open: [MENU, 'text:設定', 'text:開発者向け'] },
  { id: 'about', open: [MENU, 'text:このサイトについて'] },
  { id: 'tune', open: [MENU, 'text:設定', 'text:開発者向け', 'text:リールの動きを調整する'] },
];

const locate = (page: Page, step: Step) => {
  if (step.startsWith('text:')) return page.getByRole('button', { name: step.slice(5), exact: true }).filter({ visible: true }).last();
  if (step.startsWith('role=tab:')) return page.getByRole('tab', { name: step.slice(9), exact: true });
  return page.locator(step).filter({ visible: true }).first();
};

const browser = await chromium.launch({ executablePath: process.env.CHROME, args: process.argv.includes('--soft') ? ['--enable-unsafe-swiftshader'] : ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const skipped: string[] = [];
try {
  for (const m of ['m1', 'm2']) {
    for (const [size, viewport] of sizes) {
      const touch = size !== 'pc';
      const fresh = async (notice: boolean): Promise<Page> => {
        const page = await browser.newPage({ viewport, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, isMobile: touch });
        page.setDefaultTimeout(120000);
        page.on('pageerror', (e) => console.error(m, size, e.message));
        await page.addInitScript(
          ({ m, log, notice, theme }) => {
            if (sessionStorage.getItem('shot-init')) return;
            sessionStorage.setItem('shot-init', '1');
            localStorage.clear();
            if (!notice) localStorage.setItem('rs.notice', '1');
            localStorage.setItem(m === 'm1' ? 'rs.theme' : `rs.theme.${m}`, theme);
            localStorage.setItem(m === 'm1' ? 'rs.session' : `rs.session.${m}`, JSON.stringify({ v: 1, seed: 31, set: 0, hall: 'even', log }));
          },
          { m, log: LOG, notice, theme },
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
        if (ok) await p.screenshot({ path: `${dir}/${m}-${size}-${s.id}.png` });
        else skipped.push(`${m}-${size}-${s.id}`);
        if (legacy) {
          await p.close();
          continue;
        }
        // close whatever is open: dialogs and sheets take Escape, the desktop data panel and the tuning panel have buttons
        for (let k = 0; k < 4; k++) {
          await p.keyboard.press('Escape');
          await p.waitForTimeout(150);
        }
        for (const sel of ['button[aria-label="データを閉じる"]', '#tune-close', 'nav button[aria-pressed="true"]:has-text("データ")']) {
          const el = p.locator(sel).filter({ visible: true });
          // a sheet may already be sliding away after Escape
          if (await el.count()) await el.first().click({ timeout: 2000 }).catch(() => undefined);
        }
        await p.waitForTimeout(300);
      }
      await page?.close();
    }
  }
} finally {
  await browser.close();
}
console.log(`saved to ${dir}${skipped.length ? `; skipped: ${skipped.join(', ')}` : ''}`);
