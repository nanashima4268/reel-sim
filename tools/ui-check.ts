/**
 * Drives the HTML UI in a browser (docs/ui/PLAN.md §9 U4, U6): who gets the keys (the game, or
 * the control under the keyboard focus), what is saved on the device, and touch target sizes. Needs a server like tools/ui-shots.ts; prints one line per check.
 *   CHROME=<chromium headless shell> node tools/ui-check.ts [--port 5197]
 */
import { chromium, type Page } from '@playwright/test';

const port = process.argv.includes('--port') ? process.argv[process.argv.indexOf('--port') + 1] : '5197';
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
};
const games = async (p: Page) => Number(await p.locator('header dl > div').nth(1).locator('dd').innerText());
const open = async () => {
  const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  p.setDefaultTimeout(5000);
  await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  await p.goto(`http://localhost:${port}/?m=m1&seed=31&set=6&wait=0`);
  await p.waitForFunction(() => !document.getElementById('loading'));
  return p;
};
const bar = (p: Page, name: string | RegExp) => p.getByRole('navigation').getByRole('button', { name });
/** moves the focus with Tab, so that it counts as keyboard focus */
const tabTo = async (p: Page, name: string) => {
  for (let i = 0; i < 12; i++) {
    await p.keyboard.press('Tab');
    const at = await p.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.trim());
    if (at === name) return true;
  }
  return false;
};
try {
  let p = await open();
  check('Tab reaches データ', await tabTo(p, 'データ'));
  await p.keyboard.press('Enter');
  await p.waitForTimeout(600);
  check('Enter on データ opens the data screen', await p.getByRole('complementary', { name: 'データ' }).isVisible());
  check('… and does not start a game', (await games(p)) === 0);
  const tab = p.getByRole('tab', { name: '台上' });
  for (let i = 0; i < 12 && !(await tab.evaluate((el) => el === document.activeElement).catch(() => false)); i++) await p.keyboard.press('Tab');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  check('→ on a tab moves to the next tab', (await p.getByRole('tab', { name: '小役' }).getAttribute('aria-selected')) === 'true');
  await p.close();

  p = await open();
  check('Tab reaches メニュー', await tabTo(p, 'メニュー'));
  await p.keyboard.press('Space');
  await p.waitForTimeout(400);
  check('Space on メニュー opens the menu', await p.getByRole('button', { name: '台を選ぶ' }).isVisible());
  await p.keyboard.press('Escape');
  await p.waitForTimeout(300);
  check('Escape closes it and returns the focus', await bar(p, 'メニュー').evaluate((el) => el === document.activeElement));
  await p.close();

  // with the mouse, the game keeps its keys even though the clicked button holds the focus
  p = await open();
  await bar(p, /視点/).click();
  await p.keyboard.press('Space');
  await p.waitForTimeout(200);
  check('after a mouse click, Space still pulls the lever', (await games(p)) === 1);
  check('… and does not press the button again', (await bar(p, /視点/).innerText()).includes('全体'));
  await p.close();

  p = await open();
  await bar(p, 'メニュー').click();
  await p.getByRole('button', { name: '設定', exact: true }).click();
  await p.getByRole('dialog', { name: '設定' }).waitFor();
  await p.keyboard.press('j');
  await p.keyboard.press('b');
  await p.keyboard.press('Space');
  await p.waitForTimeout(200);
  check('no game starts while a dialog is open', (await games(p)) === 0);
  await p.close();

  // --- every colour scheme of both machines reaches the buttons and the bars
  p = await open();
  const seen = new Set<string>();
  for (const m of ['m1', 'm2'])
    for (const t of ['0', '1', '2']) {
      await p.evaluate(([m, t]) => localStorage.setItem(m === 'm1' ? 'rs.theme' : 'rs.theme.m2', t), [m, t]);
      await p.goto(`http://localhost:${port}/?m=${m}&seed=31&wait=0`);
      await p.waitForFunction(() => !document.getElementById('loading'));
      seen.add(await p.locator('nav').evaluate((el) => getComputedStyle(el).getPropertyValue('--primary') + getComputedStyle(el).getPropertyValue('--bar')));
    }
  check(`six colour schemes, six sets of colours (${seen.size})`, seen.size === 6);
  await p.close();

  // --- saving: a session of 5 games with the setting hidden, then each change is stored at once
  p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(5000);
  await p.addInitScript(() => {
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1');
    const old = { 'rs.notice': '1', 'rs.yen': '1', 'rs.lend': '50', 'rs.exch': '5', 'rs.offset': '35', 'rs.hall': 'event', 'rs.theme': '1' };
    for (const [k, v] of Object.entries(old)) localStorage.setItem(k, v);
    localStorage.setItem('rs.session', JSON.stringify({ v: 1, seed: 31, set: 0, hall: 'event', log: '001020'.repeat(5) }));
  });
  const ls = (k: string) => p.evaluate((k) => localStorage.getItem(k), k);
  const ready = () => p.waitForFunction(() => !document.getElementById('loading'));
  const menu = async (item: string) => {
    await bar(p, 'メニュー').tap();
    await p.getByRole('button', { name: item, exact: true }).tap();
    await p.waitForTimeout(1200);
  };
  /** visible controls smaller than 44 px (the switch is tapped through its 44 px row) */
  const small = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('nav button, aside button, [role=dialog] button, [role=dialog] input')]
        .filter((e) => !e.matches('[role=switch], input[type=range]'))
        .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim() || e.id, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width && r.height && (r.height < 43.5 || r.width < 35))
        .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
  await p.goto(`http://localhost:${port}/?m=m1&wait=0`);
  await ready();
  check('the old session is restored', (await games(p)) === 5);
  await bar(p, 'データ').tap();
  await p.waitForTimeout(900);
  let s = await small();
  check(`touch targets: data ${s.join(', ')}`, !s.length);
  await bar(p, 'データ').tap();
  await p.waitForTimeout(700);
  await menu('設定');
  s = await small();
  check(`touch targets: settings ${s.join(', ')}`, !s.length);
  const val = (id: string) => p.locator(id).inputValue();
  check('old settings are shown', (await val('#set-lend')) === '50' && (await val('#set-exch')) === '5' && (await val('#set-offset')) === '35');
  await p.locator('#set-lend').fill('47');
  await p.locator('#set-lend').press('Enter');
  check('a changed rate is saved at once', (await ls('rs.lend')) === '47');
  await p.locator('#set-level').fill('3');
  check('the volume is saved at once', JSON.parse((await ls('rs.sound')) ?? '{}').level === 3);
  await p.getByRole('radio', { name: /^C：/ }).tap();
  await p.waitForTimeout(500);
  check('the colour scheme is saved and applied', (await ls('rs.theme')) === '2' && (await p.evaluate(() => document.documentElement.dataset.theme)) === 'C');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  await menu('台を選ぶ');
  s = await small();
  check(`touch targets: pick ${s.join(', ')}`, !s.length);
  await p.getByRole('radio', { name: /^標準/ }).tap();
  await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: 'この条件で新しい台' }).tap()]);
  await ready();
  const h = JSON.parse((await ls('rs.history')) ?? '[]');
  check('moving on records the machine', h.length === 1 && h[0].games === 5 && h[0].hall === 'event' && h[0].machine === 'm1');
  check('… closes the counter’s day', JSON.parse((await ls('rs.counter.m1')) ?? '{}').days?.length === 1);
  check('… and starts a new one with the chosen hall', (await games(p)) === 0 && (await ls('rs.hall')) === 'normal');
  const shown = await p.locator('body').innerText();
  check('the setting is not shown anywhere', !/設定[1-6１-６]/.test(shown));
  await p.close();
} finally {
  await browser.close();
}
process.exitCode = failed ? 1 : 0;
