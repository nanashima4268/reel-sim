/**
 * Screenshots of the machine #2 LCD (server and browser: tools/browser.ts):
 *   node tools/lcd.ts <name>            every state of lcd-preview.html → out/lcd/<name>/<state>.png
 *   node tools/lcd.ts <name> --motion   six successive frames of the mine, 500 ms apart
 *   node tools/lcd.ts <name> --cabinet  also the cabinet focus view of ?m=m2&seed=31&set=6&wait=0
 *   node tools/lcd.ts <name> --play     real play on the cabinet: for each target state, a session
 *                                       (seed 31, setting 6) is replayed up to that state, then one game
 *                                       is played by keyboard; shots before, at the lever, after the
 *                                       third stop and after the outcome → out/lcd/<name>/play-<target>-*.png
 *   node tools/lcd.ts <name> --m3       machine #3's LCD instead (fox-preview.html), → out/lcd/<name>/m3-<state>.png
 *   node tools/lcd.ts <name> [--m3] --clip rush1:3000,art:2000
 *                                       films states that go on for so many ms → <state>.mp4 (30 fps, needs ffmpeg)
 *   node tools/lcd.ts <name> --same     compares the pause before a win with the one before a loss, pixel by pixel; exit code 1 if
 *                                       they differ
 * THEME=0..2 picks the colour scheme.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { AtController } from '../src/engine/at.ts';
import { ORDERS } from '../src/engine/control.ts';
import { CompiledMachine, Machine } from '../src/engine/machine.ts';
import { Rng } from '../src/engine/rng.ts';
import { versionOf } from '../src/machines/registry.ts';
import { Director, type Stage } from '../src/engine/show.ts';
import { makeM2Form } from '../src/machines/m2.ts';
import { M2, M2_SHOW } from '../src/machines/m2-final.ts';
import { devServer, launch } from './browser.ts';

/** Replay the cabinet's streams in Node and return the press log up to the first game after which `want` holds. */
function sessionTo(seed: number, setting: number, want: (s: Stage, at: AtController) => boolean, skip = 0): { log: string; games: number } {
  const cm = new CompiledMachine(makeM2Form(M2));
  const tagOf = cm.spec.lottery.map((e) => e.tag);
  const m = new Machine(cm, setting, new Rng(seed));
  const at = new AtController(cm, setting, new Rng((seed ^ 0x2468ace0) >>> 0));
  const dir = new Director(M2_SHOW, setting, (seed ^ 0x0f0f0f0f) >>> 0);
  const prng = new Rng(99);
  let log = '';
  let hits = 0;
  for (let g = 0; g < 200000; g++) {
    const b = m.begin();
    const tag = b.mode === 'normal' && b.entry >= 0 ? tagOf[b.entry] : undefined;
    dir.lever(at, tag, b.mode, at.peek(b.entry, b.mode));
    const nav = at.nav(b.entry, b.mode);
    for (const r of nav ? ORDERS[nav[0]] : ORDERS[0]) {
      const pi = prng.int(m.m.reels.n);
      m.stopReel(r, pi);
      log += r.toString(36) + pi.toString(36);
    }
    const res = m.finish();
    dir.after(at, tag, at.after(res), res.mode);
    if (want(dir.stage, at) && hits++ >= skip) return { log, games: g + 1 };
  }
  throw new Error('state not reached');
}

const theme = Number(process.env.THEME ?? 0);
const dir = 'out/lcd/' + (process.argv[2] ?? 'current');
await mkdir(dir, { recursive: true });
const [server, browser] = await Promise.all([devServer(), launch()]);
try {
  const page = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
  page.on('pageerror', console.error);
  const motion = process.argv.includes('--motion') ? '&only=normal&motion' : '';
  const m3 = process.argv.includes('--m3');
  const clipAt = process.argv.indexOf('--clip');
  const extra = process.env.QUERY ? '&' + process.env.QUERY : '';
  await page.goto(`${server.origin}/${m3 ? 'fox' : 'lcd'}-preview.html?theme=${theme}${motion}${clipAt > 0 || process.argv.includes('--same') ? '&only=' : ''}${extra}`);
  await page.waitForFunction(() => '__ready' in window, undefined, { timeout: 60000 });
  if (process.argv.includes('--same')) {
    const differ = await page.evaluate(() => (window as unknown as { __same: () => Record<string, number> }).__same());
    console.log(differ);
    if (Object.values(differ).some(Boolean)) process.exitCode = 1;
  }
  if (clipAt > 0)
    for (const item of process.argv[clipAt + 1].split(',')) {
      const [name, ms] = item.split(':');
      const frames = await page.evaluate(([n, ms]) => (window as unknown as { __clip: (n: string, ms: number, fps: number) => Promise<string[]> }).__clip(n, Number(ms), 30), [name, ms ?? '2000']);
      const jpegs = Buffer.concat(frames.map((f) => Buffer.from(f.split(',')[1], 'base64')));
      const file = `${dir}/${m3 ? 'm3-' : ''}${name}.mp4`;
      execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', '30', '-i', '-', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-vf', 'pad=ceil(iw/2)*2:ceil(ih/2)*2', '-movflags', '+faststart', file], { input: jpegs });
      console.log(file, `${frames.length} frames`);
    }
  const shots = await page.evaluate(() =>
    [...document.querySelectorAll('figure')].map((f) => [(f as HTMLElement).dataset.name!, f.querySelector('canvas')!.toDataURL().split(',')[1]]),
  );
  for (const [name, png] of shots) await writeFile(`${dir}/${m3 ? 'm3-' : ''}${name}.png`, Buffer.from(png, 'base64'));
  if (shots.length) console.log(`${shots.length} states → ${dir}`);
  const cues = await page.evaluate(() => [...document.querySelectorAll('figure')].map((f) => `${(f as HTMLElement).dataset.name}: ${(f as HTMLElement).dataset.cues ?? ''}`));
  if (!m3 && shots.length) await writeFile(`${dir}/cues.txt`, cues.join('\n') + '\n');
  if (process.argv.includes('--play')) {
    const targets: [string, (s: Stage, at: AtController) => boolean][] = [
      ['normal', (s) => s.kind === 'normal' && s.scene === 0],
      ['deep', (s) => s.kind === 'pre' && s.phase === 'deep'],
      ['rush', (s) => s.kind === 'pre' && s.phase === 'rush' && s.step === 3],
      ['cz', (s) => s.kind === 'cz' && s.left === 10],
      ['at', (s, at) => s.kind === 'at' && at.setLeft === 40],
      ['judge', (s) => s.kind === 'at' && s.judge === 3],
    ];
    for (const [name, want] of targets) {
      const { log, games } = sessionTo(31, 5, want);
      const p = await browser.newPage({ viewport: { width: 800, height: 1000 } });
      p.setDefaultTimeout(120000);
      p.on('pageerror', console.error);
      await p.addInitScript(([t, log, ver]) => {
        if (sessionStorage.getItem('seeded')) return;
        sessionStorage.setItem('seeded', '1');
        localStorage.setItem('rs.theme.m2', String(t));
        localStorage.setItem('rs.notice', '1');
        localStorage.setItem('rs.session.m2', JSON.stringify({ v: 2, seed: 31, set: 6, hall: 'even', log, ver }));
      }, [theme, log, versionOf('m2')] as const);
      await p.route('**/src/front/slot.ts*', async (route) => {
        const response = await route.fetch();
        const body = (await response.text()).replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
        await route.fulfill({ response, body });
      });
      await p.goto(`${server.origin}/?m=m2&wait=0`);
      await p.waitForFunction(() => 'cab' in window);
      await p.addStyleTag({ content: '#view { top: 0; height: 100% }' });
      const shot = async (k: string) => {
        const png = await p.evaluate(() => {
          const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
          cab.setView('focus');
          cab.renderer.render(cab.scene, cab.camera);
          return cab.renderer.domElement.toDataURL().split(',')[1];
        });
        await writeFile(`${dir}/play-${name}-${k}.png`, Buffer.from(png, 'base64'));
      };
      await p.waitForTimeout(800);
      await shot('0idle');
      await p.keyboard.press('Space');
      await p.waitForTimeout(650);
      await shot('1lever');
      const nav = await p.evaluate(() => (window as unknown as { __lcdView: { nav: number[] | null } }).__lcdView.nav);
      const order = nav ? [0, 1, 2].sort((a, b) => nav[a] - nav[b]) : [0, 1, 2];
      for (const r of order) {
        await p.waitForTimeout(450);
        await p.keyboard.press(String(r + 1));
      }
      await p.waitForTimeout(250);
      await shot('2stop3');
      await p.waitForTimeout(1700);
      await shot('3after');
      console.log(name, `${games}G`, await p.evaluate(() => JSON.stringify((window as unknown as { __lcdView: { stage: unknown } }).__lcdView.stage)));
      await p.close();
    }
  }
  if (process.argv.includes('--cabinet')) {
    const p = await browser.newPage({ viewport: { width: 800, height: 1000 } });
    p.setDefaultTimeout(120000);
    await p.addInitScript((t) => localStorage.setItem('rs.theme.m2', String(t)), theme);
    await p.route('**/src/front/slot.ts*', async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replace('cab.renderer.render(', 'window.cab = cab; cab.renderer.render(');
      await route.fulfill({ response, body });
    });
    await p.goto(`${server.origin}/?m=m2&seed=31&set=6&wait=0`);
    await p.waitForFunction(() => 'cab' in window);
    await p.addStyleTag({ content: '#view { top: 0; height: 100% }' });
    await p.waitForTimeout(500);
    const png = await p.evaluate(() => {
      const cab = (window as unknown as { cab: import('../src/front/cabinet.ts').Cabinet }).cab;
      cab.setView('focus');
      cab.renderer.render(cab.scene, cab.camera);
      return cab.renderer.domElement.toDataURL().split(',')[1];
    });
    await writeFile(`${dir}/cabinet-focus.png`, Buffer.from(png, 'base64'));
  }
} finally {
  await browser.close();
  await server.close();
}
