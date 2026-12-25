/**
 * Drives the HTML UI in a browser (docs/specs/ui.md): who gets the keys (the game, or
 * the control under the keyboard focus), what is saved on the device, and touch target sizes. Server and browser: tools/browser.ts; prints one line per check.
 *   node tools/ui-check.ts [--port <n>]
 */
import type { Page } from '@playwright/test';
import { versionOf } from '../src/machines/registry.ts';
import { devServer, launch } from './browser.ts';

const [server, browser] = await Promise.all([devServer(), launch()]);
let failed = 0;
const check = (name: string, ok: boolean) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
};
/** games played, from the cabinet's own count (the UI leaves it to the machine) */
const games = (p: Page) => p.evaluate(() => (window as unknown as { __games: () => number }).__games());
const open = async () => {
  const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  p.setDefaultTimeout(20000);
  await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  await p.goto(`${server.origin}/?m=m1&seed=31&set=6&wait=0`);
  await p.waitForFunction(() => !document.getElementById('loading'));
  // right after loading the page misses Tab presses for a moment
  await p.waitForTimeout(1000);
  return p;
};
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
  const tab = p.getByRole('tab', { name: '推測' });
  for (let i = 0; i < 12 && !(await tab.evaluate((el) => el === document.activeElement).catch(() => false)); i++) await p.keyboard.press('Tab');
  await p.keyboard.press('ArrowRight');
  await p.waitForTimeout(200);
  check('→ on a tab moves to the next tab', (await p.getByRole('tab', { name: '当たり' }).getAttribute('aria-selected')) === 'true');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(200);
  check('Escape closes the data screen', (await p.getByRole('complementary').count()) === 0);
  await p.close();

  // with the mouse, the game keeps its keys even though the clicked button holds the focus
  p = await open();
  const view = p.getByRole('button', { name: '視点', exact: true });
  await view.click();
  await p.keyboard.press('Space');
  await p.waitForTimeout(200);
  check('after a mouse click, Space still pulls the lever', (await games(p)) === 1);
  check('… and does not press the button again', (await view.getAttribute('aria-pressed')) === 'true');
  await p.close();

  // --- nothing covers what the player presses, at any size, with and without a panel
  type W = { __pressPoints: () => [number, number][] };
  const SIZES = { pc: [1366, 850], small: [1024, 700], wide: [1920, 1080], phone: [390, 844], tiny: [360, 640], land: [844, 390], low: [667, 375], tablet: [768, 1024] };
  for (const [name, [width, height]] of Object.entries(SIZES))
    for (const m of ['m1', 'm2'])
      for (const panel of [false, true]) {
        if (panel && width < 840 && height > 520) continue; // a page covers the cabinet on purpose
        p = await browser.newPage({ viewport: { width, height } });
        p.setDefaultTimeout(20000);
        await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
        await p.goto(`${server.origin}/?m=${m}&seed=31&wait=0`);
        await p.waitForFunction(() => !document.getElementById('loading'));
        if (panel) await p.getByRole('button', { name: 'データ', exact: true }).click();
        await p.waitForTimeout(900);
        const hidden = await p.evaluate(() => {
          const names = ['lever', 'bet', 'stop1', 'stop2', 'stop3', 'reel1', 'reel2', 'reel3'];
          return (window as unknown as W).__pressPoints().flatMap(([x, y], i) => (document.elementFromPoint(x, y)?.id === 'view' ? [] : [names[i]]));
        });
        check(`${name} ${m}${panel ? ' + panel' : ''}: the machine's controls are free ${hidden.join(', ')}`, !hidden.length);
        await p.close();
      }

  // --- aiming: larger reels with the stops free, the lever under the thumb, a speed that waits for the next game
  type Cab = { __cab: { reels: { rotation: { x: number } }[] } };
  for (const [name, [width, height]] of Object.entries(SIZES))
    for (const m of ['m1', 'm2']) {
      p = await browser.newPage({ viewport: { width, height } });
      p.setDefaultTimeout(20000);
      await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
      await p.goto(`${server.origin}/?m=${m}&seed=31&wait=0`);
      await p.waitForFunction(() => !document.getElementById('loading'));
      const pitch = () => p.evaluate(() => ((q) => q[6][0] - q[5][0])((window as unknown as W).__pressPoints()));
      const before = await pitch();
      await p.getByRole('button', { name: /^目押しの視点にする/ }).click();
      await p.waitForTimeout(600);
      const hidden = await p.evaluate(() => {
        const names = ['lever', 'bet', 'stop1', 'stop2', 'stop3', 'reel1', 'reel2', 'reel3'];
        return (window as unknown as W).__pressPoints().flatMap(([x, y], i) => i > 1 && document.elementFromPoint(x, y)?.id !== 'view' ? [names[i]] : []);
      });
      check(`aim ${name} ${m}: stops and reels are free ${hidden.join(', ')}`, !hidden.length);
      const ratio = (await pitch()) / before;
      check(`… and the reels are larger (${ratio.toFixed(2)})`, ratio > 1.05);
      await p.close();
    }
  p = await browser.newPage({ viewport: { width: 390, height: 699 }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(20000);
  await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  await p.goto(`${server.origin}/?m=m1&seed=31&wait=0`);
  await p.waitForFunction(() => !document.getElementById('loading'));
  await p.getByRole('button', { name: /^目押しの視点にする/ }).tap();
  const turn = () =>
    p.evaluate(async () => {
      const reel = (window as unknown as Cab).__cab.reels[0];
      const read = () => new Promise<[number, number]>((r) => requestAnimationFrame(() => r([performance.now(), reel.rotation.x])));
      const a = await read();
      await new Promise((r) => setTimeout(r, 400));
      const b = await read();
      return ((b[1] - a[1]) / (Math.PI * 2) / (b[0] - a[0])) * 60000;
    });
  const stopAll = async () => {
    for (const k of 'jkl') {
      await p.keyboard.press(k);
      await p.waitForTimeout(1100);
    }
  };
  await p.getByRole('button', { name: 'レバー' }).tap();
  await p.waitForTimeout(500);
  check('the lever key starts a game', (await games(p)) === 1);
  await p.getByRole('button', { name: /^リールの速さを変える/ }).tap();
  const now = await turn();
  check(`a new speed leaves the running game alone (${now.toFixed(0)} rpm)`, Math.abs(now - 80) < 4);
  await stopAll();
  await p.getByRole('button', { name: 'レバー' }).tap();
  await p.waitForTimeout(500);
  const next = await turn();
  check(`… and holds from the next one (${next.toFixed(0)} rpm)`, Math.abs(next - 60) < 4);
  await stopAll();
  await p.reload();
  await p.waitForFunction(() => !document.getElementById('loading'));
  check('view and speed are kept', await p.getByRole('button', { name: 'リールの速さを変える（今は×0.75）' }).isVisible());
  await p.close();

  // --- the phone's back gesture closes a page
  p = await browser.newPage({ viewport: { width: 390, height: 844 } });
  p.setDefaultTimeout(20000);
  await p.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  await p.goto(`${server.origin}/?m=m1&seed=31&wait=0`);
  await p.waitForFunction(() => !document.getElementById('loading'));
  await p.getByRole('button', { name: '設定', exact: true }).click();
  await p.getByRole('button', { name: 'データ', exact: true }).click();
  await p.waitForTimeout(300);
  await p.evaluate(() => history.back());
  await p.waitForTimeout(400);
  check('back closes the page and stays on the site', (await p.getByRole('complementary').count()) === 0 && p.url().includes('m=m1'));
  await p.getByRole('button', { name: 'データ', exact: true }).click();
  await p.waitForTimeout(300);
  await p.getByRole('button', { name: '遊技', exact: true }).click();
  await p.waitForTimeout(400);
  check('closing it leaves no extra step in the history', !(await p.evaluate(() => history.state?.panel)));
  await p.close();

  // --- every colour scheme of both machines reaches the buttons and the bars
  p = await open();
  const seen = new Set<string>();
  for (const m of ['m1', 'm2'])
    for (const t of ['0', '1', '2']) {
      await p.evaluate(([m, t]) => localStorage.setItem(m === 'm1' ? 'rs.theme' : 'rs.theme.m2', t), [m, t]);
      await p.goto(`${server.origin}/?m=${m}&seed=31&wait=0`);
      await p.waitForFunction(() => !document.getElementById('loading'));
      seen.add(await p.locator('nav').first().evaluate((el) => getComputedStyle(el).getPropertyValue('--primary') + getComputedStyle(el).getPropertyValue('--highlight')));
    }
  check(`six colour schemes, six sets of colours (${seen.size})`, seen.size === 6);
  await p.close();

  // --- saving: a session of 5 games with the setting hidden, then each change is stored at once
  p = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  p.setDefaultTimeout(20000);
  await p.addInitScript((ver) => {
    if (sessionStorage.getItem('init')) return;
    sessionStorage.setItem('init', '1');
    const old = { 'rs.notice': '1', 'rs.yen': '1', 'rs.lend': '50', 'rs.exch': '5', 'rs.offset': '35', 'rs.hall': 'event', 'rs.theme': '1' };
    for (const [k, v] of Object.entries(old)) localStorage.setItem(k, v);
    localStorage.setItem('rs.session', JSON.stringify({ v: 2, seed: 31, set: 0, hall: 'event', log: '001020'.repeat(5), ver }));
  }, versionOf('m1'));
  const ls = (k: string) => p.evaluate((k) => localStorage.getItem(k), k);
  const ready = () => p.waitForFunction(() => !document.getElementById('loading'));
  const go = async (name: string) => {
    await p.getByRole('navigation').getByRole('button', { name, exact: true }).tap();
    await p.waitForTimeout(900);
  };
  /** visible controls smaller than 44 px (the switch is tapped through its 44 px row) */
  const small = () =>
    p.evaluate(() =>
      [...document.querySelectorAll('nav button, aside button, aside input, aside select, [role=group] button')]
        .filter((e) => !e.matches('[role=switch], input[type=range]'))
        .map((e) => ({ t: (e.getAttribute('aria-label') ?? e.textContent ?? '').trim() || e.id, r: e.getBoundingClientRect() }))
        .filter(({ r }) => r.width && r.height && (r.height < 43.5 || r.width < 35))
        .map(({ t, r }) => `${t} ${Math.round(r.width)}x${Math.round(r.height)}`),
    );
  await p.goto(`${server.origin}/?m=m1&wait=0`);
  await ready();
  check('the old session is restored', (await games(p)) === 5);
  let s = await small();
  check(`touch targets: play ${s.join(', ')}`, !s.length);
  await go('データ');
  s = await small();
  check(`touch targets: data ${s.join(', ')}`, !s.length);
  await p.getByRole('tab', { name: '当たり' }).tap();
  s = await small();
  check(`touch targets: hits ${s.join(', ')}`, !s.length);
  await go('設定');
  s = await small();
  check(`touch targets: settings ${s.join(', ')}`, !s.length);
  const val = (id: string) => p.locator(id).inputValue();
  check('old settings are shown', (await val('#set-lend')) === '50' && (await val('#set-exch')) === '5' && (await val('#set-offset')) === '35');
  await p.locator('#set-lend').fill('47');
  await p.locator('#set-lend').press('Enter');
  check('a changed rate is saved at once', (await ls('rs.lend')) === '47');
  await p.locator('#set-level').fill('3');
  check('the volume is saved at once', JSON.parse((await ls('rs.sound')) ?? '{}').level === 3);
  await p.getByRole('radio', { name: /白パール/ }).tap();
  await p.waitForTimeout(500);
  check('the colour scheme is saved and applied', (await ls('rs.theme')) === '2' && (await p.evaluate(() => document.documentElement.dataset.theme)) === 'C');
  const drawn = () => p.evaluate(() => (window as unknown as { __cab: { room: { view: unknown } } }).__cab.room.view !== null);
  check('the hall is drawn at first, and nothing asks to load again', (await drawn()) && !(await p.getByRole('button', { name: '読み直して反映する' }).count()));
  await p.getByRole('radio', { name: '最も軽い' }).tap();
  s = await small();
  check(`touch targets: graphics ${s.join(', ')}`, !s.length && (await ls('rs.graphics')) === 'lightest');
  await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: '読み直して反映する' }).tap()]);
  await ready();
  check('lighter graphics: no hall, and the same games go on', !(await drawn()) && (await games(p)) === 5);
  await go('台を選ぶ');
  s = await small();
  check(`touch targets: pick ${s.join(', ')}`, !s.length);
  await p.getByRole('radio', { name: /^標準/ }).tap();
  await Promise.all([p.waitForEvent('load'), p.getByRole('button', { name: '新しい台で打つ' }).tap()]);
  await ready();
  const h = JSON.parse((await ls('rs.history')) ?? '[]');
  check('moving on records the machine', h.length === 1 && h[0].games === 5 && h[0].hall === 'event' && h[0].machine === 'm1');
  check('… closes the counter’s day', JSON.parse((await ls('rs.counter.m1')) ?? '{}').days?.length === 1);
  check('… and starts a new one with the chosen hall', (await games(p)) === 0 && (await ls('rs.hall')) === 'normal');
  await go('データ');
  const shown = [await p.locator('body').innerText()];
  await p.getByRole('tab', { name: '当たり' }).tap();
  shown.push(await p.locator('body').innerText());
  // 設定5・6の見込み is the question being asked; the machine's own setting must not appear
  check('the setting is not shown anywhere', !/設定[1-6１-６](?!・)/.test(shown.join('\n')));
  await p.close();
} finally {
  await browser.close();
  await server.close();
}
process.exitCode = failed ? 1 : 0;
