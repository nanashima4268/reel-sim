/**
 * Checks the service worker (docs/specs/offline.md): playing without a network, when a new version
 * takes over, and its emergency removal. Serves dist/ itself and publishes altered copies of it.
 *   npm run build && SW_OFF=1 npx vite build --outDir out/sw-off && CHROME=<chromium> node tools/offline-check.ts
 */
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join } from 'node:path';

const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
let site = 'dist';
let down = false;
const asked: string[] = [];
const server = createServer(async (q, r) => {
  if (down) return void q.socket.destroy();
  const path = new URL(q.url!, 'http://x').pathname;
  asked.push(path);
  try {
    const body = await readFile(join(site, path === '/' ? 'index.html' : path));
    r.writeHead(200, { 'content-type': TYPES[extname(path) || '.html'] ?? 'application/octet-stream', 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'max-age=0, must-revalidate' }).end(body);
  } catch {
    r.writeHead(404).end();
  }
});
await new Promise<void>((r) => server.listen(0, r));
const base = `http://localhost:${(server.address() as { port: number }).port}`;

/** a later version: the page is marked, and the worker's list and the machines' versions follow */
const publish = async (n: number, ends = false) => {
  const dir = `out/sw-v${n}`;
  await rm(dir, { recursive: true, force: true });
  await cp('dist', dir, { recursive: true });
  await writeFile(`${dir}/index.html`, (await readFile('dist/index.html', 'utf8')).replace('<html', `<html data-v="${n}"`));
  const sw = await readFile('dist/sw.js', 'utf8');
  const next = sw.replace(/"revision":"[0-9a-f]{32}","url":"index\.html"/, `"revision":"${String(n).padStart(32, '0')}","url":"index.html"`);
  if (next === sw) throw new Error('index.html is not in the list of sw.js');
  await writeFile(`${dir}/sw.js`, next);
  if (ends) await writeFile(`${dir}/versions.json`, '{"m1":"other"}');
  site = dir;
};

let failed = 0;
const check = (name: string, ok: boolean, got: unknown = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : `: ${JSON.stringify(got)}`}`);
};
const browser = await chromium.launch({ executablePath: process.env.CHROME, args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] });
const ready = (p: Page) => p.waitForFunction(() => !document.getElementById('loading'), undefined, { timeout: 60_000 });
const visitor = async () => {
  const c = await browser.newContext({ viewport: { width: 1366, height: 850 } });
  await c.addInitScript(() => localStorage.setItem('rs.notice', '1'));
  return c;
};
const open = async (c: BrowserContext, path = '?m=m1&wait=0') => {
  const p = await c.newPage();
  await p.goto(`${base}/${path}`);
  await ready(p);
  return p;
};
const kept = (p: Page) => p.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated', undefined, { timeout: 60_000 });
const v = (p: Page) => p.evaluate(() => document.documentElement.dataset.v ?? '1');
const games = (p: Page) => p.evaluate(() => (window as unknown as { __games: () => number }).__games());
const look = (p: Page) => p.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => r!.update()).then(() => undefined));
const notice = (p: Page) => p.getByRole('status').filter({ hasText: /新しい版|新しくなります/ });
const musicKept = (p: Page) => p.evaluate(() => caches.open('rs-music').then((x) => x.keys()).then((k) => k.length));
const until = (p: Page, n: string) => p.waitForFunction((x) => document.documentElement?.dataset.v === x && !document.getElementById('loading'), n, { timeout: 60_000 });
const saved = (p: Page) => p.evaluate(() => JSON.parse(localStorage.getItem('rs.session') || 'null') as { log: string; ver: string } | null);

try {
  await mkdir('out', { recursive: true });
  const c = await visitor();
  let p = await open(c);
  await kept(p);
  check('the first visit does not download the music', !asked.some((x) => x.includes('/music/')) && (await musicKept(p)) === 0);
  const twice = asked.filter((x, i) => x.startsWith('/assets/') && asked.indexOf(x) !== i);
  check('… nor any hashed file twice', !twice.length, twice);

  down = true;
  for (const m of ['m1', 'm2', 'm3']) {
    await p.goto(`${base}/?m=${m}&wait=0`);
    await ready(p);
    const before = await games(p);
    await p.getByRole('button', { name: 'オート' }).click();
    await p.waitForFunction((n) => (window as unknown as { __games: () => number }).__games() > n + 1, before, { timeout: 90_000 });
    const sounds = await p.evaluate(async () => [(await fetch('./sounds/mech-lever.mp3')).status, await fetch('./sounds/music/b7-suspense.mp3').then((r) => r.status, () => 'none')]);
    check(`${m} plays without a network, with its sounds`, sounds[0] === 200 && sounds[1] === 'none', sounds);
  }
  await p.getByRole('button', { name: '設定' }).click();
  check('設定 says so', await p.getByText('電波がなくても遊べます。').waitFor({ timeout: 15_000 }).then(() => true, () => false));
  down = false;

  const track = await p.evaluate(async () => (await fetch('./sounds/music/b7-suspense.mp3')).status);
  down = true;
  check('a track that has played once stays', track === 200 && (await p.evaluate(async () => (await fetch('./sounds/music/b7-suspense.mp3')).status)) === 200);
  down = false;

  // --- a new version while a game is being played
  await p.goto(`${base}/?m=m1&wait=0`);
  await ready(p);
  await p.waitForTimeout(6000); // the page has registered
  const old = await saved(p);
  const versions = JSON.parse(await readFile('dist/versions.json', 'utf8'));
  check('versions.json has the version that saves carry', old?.ver === versions.m1, [old?.ver, versions.m1]);
  await publish(2);
  await look(p);
  await notice(p).waitFor({ timeout: 60_000 });
  check('a new version is announced and does not take over', (await v(p)) === '1' && (await notice(p).innerText()).includes('続きから打てます'));
  await p.screenshot({ path: 'out/app/update-notice.png' });
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(1000);
  await p.screenshot({ path: 'out/app/update-notice-phone.png' });
  await p.setViewportSize({ width: 844, height: 390 });
  await p.waitForTimeout(1000);
  await p.screenshot({ path: 'out/app/update-notice-land.png' });
  const corner = await p.getByRole('button', { name: '新しい版' }).boundingBox();
  const points = await p.evaluate(() => (window as unknown as { __pressPoints: () => number[][] }).__pressPoints());
  check('held sideways, only a key in the corner, clear of what the player presses', !!corner && corner.height >= 44 && !(await notice(p).isVisible()) && points.every(([x, y]) => x > corner.x + corner.width + 22 || y < corner.y - 22), [corner, points]);
  await p.getByRole('button', { name: '新しい版' }).click();
  check('… which leads to the offer in 設定', await p.getByRole('region', { name: '新しい版があります' }).getByRole('button', { name: '新しくする' }).waitFor({ timeout: 10_000 }).then(() => true, () => false));
  await p.keyboard.press('Escape');
  await p.setViewportSize({ width: 1366, height: 850 });
  await p.waitForTimeout(1000);
  const n = await games(p);
  await p.keyboard.press('Space');
  await p.waitForFunction((x) => (window as unknown as { __games: () => number }).__games() > x, n);
  await p.getByRole('button', { name: '新しくする' }).click();
  await p.waitForTimeout(1500);
  check('asked for during a game, it waits for the end', (await v(p)) === '1' && (await notice(p).innerText()).includes('終わると'));
  for (const k of ['j', 'k', 'l']) {
    await p.keyboard.press(k);
    await p.waitForTimeout(700);
  }
  await until(p, '2');
  check('… and that game is kept', (await games(p)) === n + 1, [await games(p), n + 1]);

  // --- the next start, and another window
  await p.waitForTimeout(6000);
  await publish(3, true);
  await look(p);
  await notice(p).waitFor({ timeout: 60_000 });
  check('says when the machine played would end', (await notice(p).innerText()).includes('今の台は終わり'));
  const second = await open(c, '?m=m2&wait=0');
  check('with another window open, a start does not switch', (await v(second)) === '2', await v(second));
  await second.close();
  await p.reload();
  await until(p, '3');
  check('alone, the next start switches', true);

  // --- one window updates while another is in the middle of a game
  await p.waitForTimeout(6000);
  const third = await open(c, '?m=m2&wait=0');
  await third.waitForTimeout(7000); // its pages are fetched and it has registered
  await publish(33);
  await look(p);
  await notice(p).waitFor({ timeout: 60_000 });
  const g = await games(third);
  await third.bringToFront();
  await third.keyboard.press('Space');
  await third.waitForFunction((x) => (window as unknown as { __games: () => number }).__games() > x, g);
  await p.bringToFront();
  await p.getByRole('button', { name: '新しくする' }).click();
  await until(p, '33');
  await third.bringToFront();
  for (const k of ['j', 'k', 'l']) {
    await third.keyboard.press(k);
    await third.waitForTimeout(700);
  }
  await third.keyboard.press('Space');
  await third.waitForFunction((x) => (window as unknown as { __games: () => number }).__games() > x + 1, g, { timeout: 15_000 });
  await third.getByRole('button', { name: 'データ', exact: true }).click();
  check('the other window plays on in its version, and its pages open', (await v(third)) === '3' && (await third.getByRole('tab', { name: '推測' }).waitFor({ timeout: 10_000 }).then(() => true, () => false)), await v(third));
  await third.close();
  await p.bringToFront();

  // --- moving to another machine
  await p.waitForTimeout(6000);
  await publish(4);
  await look(p);
  await notice(p).waitFor({ timeout: 60_000 });
  await p.getByRole('button', { name: '台を選ぶ' }).click();
  const pick = p.getByRole('complementary', { name: '台を選ぶ' });
  await pick.getByText('紅玉坑道').first().click();
  await pick.getByRole('button', { name: 'この機種に移る' }).click();
  await until(p, '4');
  check('moving to another machine switches', p.url().includes('m=m2'), p.url());

  // --- the emergency removal
  site = 'out/sw-off';
  await p.goto(`${base}/?m=m1`);
  await p.waitForFunction(async () => !(await navigator.serviceWorker?.getRegistration()) && !document.documentElement.dataset.v && !document.getElementById('loading'), undefined, { timeout: 60_000 });
  await p.waitForTimeout(7000);
  const left = await p.evaluate(async () => [(await navigator.serviceWorker.getRegistrations()).length, (await caches.keys()).length, !!localStorage.getItem('rs.session')]);
  check('SW_OFF removes the worker and its files, and keeps the records', left[0] === 0 && left[1] === 0 && left[2] === true, left);
  await c.close();

  // --- as an installed app
  site = 'dist';
  const app = await visitor();
  await app.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }));
  p = await open(app, '?app=1');
  await kept(p);
  check('an app keeps all the music', await p.waitForFunction(() => caches.open('rs-music').then((x) => x.keys()).then((k) => k.length === 3), undefined, { timeout: 30_000, polling: 500 }).then(() => true, () => false), await musicKept(p));
  await app.close();
} finally {
  await browser.close();
  server.close();
  server.closeAllConnections();
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
