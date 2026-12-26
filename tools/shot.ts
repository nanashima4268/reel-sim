/**
 * Pictures of the game in a few seconds, the same on every run but for a rounding of a few dozen pixels:
 *   node tools/shot.ts <name> [options]                  → out/shot/<name>/<machine>-<label>.png
 *   --machines m1,m2,m3   default: all
 *   --view focus          comma-separated: focus, aim, full, counter, side, tray, or a camera x/y/z/tx/ty/tz (mm)
 *                         eye:<yaw>/<pitch>/<zoom>/<x>/<y>  the focus view as a player turns (degrees), nears and moves it (mm)
 *   --play "Space +1500 1 2 3 +3000"
 *                         steps in order, before the last pictures: a key, +<ms> to let time pass, `auto` to
 *                         switch auto play, shot:<label> for pictures on the way, down:<key> and up:<key> to hold a key
 *                         and let it go, tap:<name> to touch a part of the scene by its object's name, e.g.
 *                         tap:LENDER.lend; slide:<name>:<dx>/<dy> to slide a finger from a part by px. Time
 *                         passes as fast as it can be drawn
 *   --base <git ref>      also takes the same pictures of that commit (once; they are kept) and compares, exit code 1 if any differ:
 *                         <machine>-<label>.diff.png shows before, after, and the difference
 *   --at "<js>"           starts just before the first game for which this is true; `g` is a SceneGame (tools/scene.ts), e.g.
 *                         "g.outcomes.some((o) => o.kind === 'preFail')". `seed` and `set` in --query choose the session,
 *                         --lead <n> starts n games earlier
 *   --against <png>       compares the first picture with this file of the same size, such as a path-traced one
 *                         (tools/blender/bake.sh --view): <machine>-<label>.against.png shows the file, the game, and the difference
 *   --film <fps>          films the steps of --play from the first view → out/film/<name>-<machine>.mp4 (ffmpeg),
 *                         and writes when each step was made to <machine>.txt
 *   --page                the whole page with its controls instead of the cabinet alone
 *   --size 800x1000       --theme 0      --query "seed=31&set=6&wait=0"
 *   --eval "<js>"         prints the value of an expression at the end; `cab` is the cabinet
 *   --before "<js>"       runs before the steps and pictures, e.g. to switch a light off; `cab` and `THREE` are there
 *   --time                also times 61 drawings of the last view with the real clock, read back to one pixel
 *                         (median and 95th percentile in ms); the base commit is timed the same way
 *   --port <n>            uses a running dev server instead of starting one
 * The page's clock stands still except during the steps (hold()), so lights and effects are at the same point each time.
 */
import type { Browser, Page } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, symlinkSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { parseArgs } from 'node:util';
import type { Cabinet } from '../src/front/cabinet.ts';
import { devServer, launch, type Server, startServer } from './browser.ts';
import { type Save, saveBefore, type SceneGame } from './scene.ts';
import { HALL, sessionKey } from '../src/machines/registry.ts';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    machines: { type: 'string', default: HALL.join(',') },
    view: { type: 'string', default: 'focus' },
    play: { type: 'string', default: '' },
    base: { type: 'string' },
    page: { type: 'boolean', default: false },
    size: { type: 'string' },
    theme: { type: 'string', default: '0' },
    query: { type: 'string', default: 'seed=31&set=6&wait=0' },
    eval: { type: 'string' },
    before: { type: 'string' },
    time: { type: 'boolean', default: false },
    port: { type: 'string' },
    at: { type: 'string' },
    lead: { type: 'string', default: '0' },
    film: { type: 'string' },
    against: { type: 'string' },
  },
});
const views = opt.view.split(',');
for (const v of views) if (!v.startsWith('eye:') && !['focus', 'aim', 'full', 'counter', 'side', 'tray'].includes(v) && v.split('/').map(Number).filter(Number.isFinite).length !== 6) throw Error(`unknown view: ${v}`);
const [width, height] = (opt.size ?? (opt.page ? '1366x850' : '800x1000')).split('x').map(Number);
const dir = `out/shot/${positionals[0] ?? 'current'}`;

const query = new URLSearchParams(opt.query);
const saves = new Map<string, Save>();
if (opt.at) {
  const want = new Function('g', `return (${opt.at})`) as (g: SceneGame) => boolean;
  for (const m of opt.machines.split(',')) {
    const { save, games } = saveBefore(m, Number(query.get('seed') ?? 31), Number(query.get('set') ?? 6), want, Number(opt.lead));
    saves.set(m, save);
    console.log(m, `starts after ${games} games`);
  }
  // the save says both; a seed in the address would start a new session
  query.delete('seed');
  query.delete('set');
}

interface Held {
  cab: Cabinet;
  __cab: Cabinet;
  /** runs the page's frames and timers for this long */
  __pass: (ms: number) => Promise<void>;
}

/** Runs in the page before its own code: time moves by whole frames while loading, then only through __pass(). */
function hold() {
  const FRAME = 1000 / 60;
  let now = 0;
  let held = false;
  let id = 0;
  let frames = new Map<number, FrameRequestCallback>();
  const timers = new Map<number, { at: number; every: number; run: () => void }>();
  const { setTimeout: later, clearTimeout: cancel } = window;
  const started = Date.UTC(2026, 0, 5, 3);
  const RealDate = Date;
  window.Date = class extends RealDate {
    constructor(...a: []) {
      super(...((a.length ? a : [started + now]) as []));
    }
    static now = () => started + now;
  } as DateConstructor;
  (window as unknown as { __clock: () => number }).__clock = performance.now.bind(performance);
  performance.now = () => now;
  Object.defineProperty(Event.prototype, 'timeStamp', { get: () => now });
  let random = 1;
  Math.random = () => (random = (random * 48271) % 2147483647) / 2147483647;
  // the counter then draws at once instead of in a thread that finishes whenever it does
  Object.defineProperty(window, 'Worker', { value: undefined });
  const runFrames = () => {
    const due = frames;
    frames = new Map();
    for (const f of due.values()) f(now);
  };
  const turn = () => new Promise<void>((done) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => (port1.close(), done());
    port2.postMessage(0);
  });
  const load = async () => {
    await turn();
    if (document.getElementById('loading')) {
      now += FRAME;
      runFrames();
    } else if (!held) {
      held = true;
      now = 10_000;
    }
  };
  window.requestAnimationFrame = (f) => {
    frames.set(++id, f);
    if (!held && frames.size === 1) void load();
    return id;
  };
  window.cancelAnimationFrame = (i) => void frames.delete(i);
  // what loading waits for takes real time; ids of held timers are negative
  const timer = (repeat: boolean) => (f: () => void, ms = 0, ...args: []) => {
    if (!held && !repeat) return later(f, ms, ...args);
    timers.set(--id, { at: now + ms, every: repeat ? Math.max(1, ms) : 0, run: () => f(...args) });
    return id;
  };
  const clear = (i?: number) => (i! < 0 ? void timers.delete(i!) : cancel(i));
  Object.assign(window, { setTimeout: timer(false), setInterval: timer(true), clearTimeout: clear, clearInterval: clear });
  (window as unknown as Held).__pass = async (ms) => {
    for (const end = now + ms; now < end; ) {
      const next = Math.min(now + FRAME, end);
      for (;;) {
        const [i, t] = [...timers].filter(([, t]) => t.at <= next).sort((a, b) => a[1].at - b[1].at)[0] ?? [];
        if (!t) break;
        now = Math.max(now, t.at);
        if (t.every) t.at += t.every;
        else timers.delete(i!);
        t.run();
      }
      now = next;
      // only the last picture of the cabinet can be seen; everything else goes on as usual
      const { renderer, scene } = (window as unknown as Held).__cab;
      const { render } = renderer;
      if (now < end) renderer.render = (s, c) => void (s === scene ? s.updateMatrixWorld() : render.call(renderer, s, c));
      runFrames();
      renderer.render = render;
      await turn();
    }
  };
}

type Pictures = Map<string, Buffer>;
/** all at once, or one after another when timing, so that the pages do not share the GPU */
async function each<T, R>(items: T[], f: (item: T) => Promise<R>): Promise<R[]> {
  if (!opt.time) return Promise.all(items.map(f));
  const out: R[] = [];
  for (const item of items) out.push(await f(item));
  return out;
}
const pass = (page: Page, ms: number) => page.evaluate((ms) => (window as unknown as Held).__pass(ms), ms);

/** films the first view while time passes, and notes when each step was made */
async function startFilm(page: Page, machine: string) {
  const fps = Number(opt.film);
  mkdirSync('out/film', { recursive: true });
  const file = `out/film/${positionals[0] ?? 'current'}-${machine}`;
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-r', String(fps), '-i', '-', '-vf', 'crop=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', `${file}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise<void>((ok, bad) => ff.on('close', (code) => (code ? bad(Error('ffmpeg failed')) : ok())).on('error', bad));
  const fixed = views[0].includes('/') ? views[0].split('/').map(Number) : null;
  if (!fixed) await page.evaluate(async (view) => {
    const bridge = '/src/ui/bridge.ts';
    (await import(/* @vite-ignore */ bridge)).actions.setView(view);
  }, views[0]);
  await pass(page, 50);
  const lines: string[] = [];
  let at = 0;
  let shot = 0;
  return {
    note: (what: string) => void lines.push(`${(at / 1000).toFixed(2)}\t${what}`),
    async pass(ms: number) {
      for (const end = at + ms; at < end - 0.01; ) {
        const step = Math.min(end - at, (shot * 1000) / fps - at);
        if (step > 0.01) {
          await pass(page, step);
          at += step;
        }
        if ((shot * 1000) / fps > at + 0.01) continue;
        const jpg = await page.evaluate((to) => {
          const cab = (window as unknown as Held).__cab;
          const { renderer, scene, camera } = cab;
          if (to) (camera.position.set(to[0], to[1], to[2]), camera.lookAt(to[3], to[4], to[5]));
          renderer.render(scene, camera);
          const url = renderer.domElement.toDataURL('image/jpeg', 0.92).split(',')[1];
          if (to) cab.aim();
          return url;
        }, fixed);
        ff.stdin.write(Buffer.from(jpg, 'base64'));
        shot++;
      }
    },
    async end() {
      ff.stdin.end();
      await done;
      await writeFile(`${file}.txt`, lines.join('\n') + '\n');
      console.log(`${file}.mp4  ${(at / 1000).toFixed(1)} s`);
    },
  };
}

async function shoot(browser: Browser, origin: string, machine: string, who: string): Promise<Pictures> {
  const context = await browser.newContext({ viewport: { width, height } });
  try {
    const page = await context.newPage();
    page.setDefaultTimeout(120_000);
    page.on('pageerror', (e) => (console.error(who, e.message), (process.exitCode = 2)));
    page.on('console', (m) => m.type() === 'error' && console.error(who, m.text()));
    await page.addInitScript(hold);
    await page.addInitScript(([key, theme]) => {
      localStorage.setItem('rs.notice', '1');
      localStorage.setItem(key, theme);
    }, [machine === 'm1' ? 'rs.theme' : `rs.theme.${machine}`, opt.theme]);
    const save = saves.get(machine);
    if (save) await page.addInitScript(([key, save]) => localStorage.setItem(key, save), [sessionKey(machine), JSON.stringify(save)]);
    await page.goto(`${origin}/?m=${machine}&${query}`, { waitUntil: 'commit' });
    await page.waitForSelector('#loading', { state: 'detached' });
    if (!(await page.evaluate(() => '__cab' in window))) throw Error(`${who}: this version is too old for this tool (no window.__cab); is the branch behind origin?`);
    if (!opt.page) await page.addStyleTag({ content: '#ui-root, #toast, #nav { display: none !important }' });
    await pass(page, 1000);
    if (opt.before) {
      await page.evaluate(async (code) => {
        // the page's own copy of three, through a module of the page that exports it
        const bridge = '/src/front/three-for-tools.ts';
        const { THREE } = await import(/* @vite-ignore */ bridge);
        Object.assign(window, { cab: (window as unknown as Held).__cab, THREE });
        await (0, eval)(`(async () => { ${code}\n})()`);
      }, opt.before);
      await pass(page, 50);
    }

    const pictures: Pictures = new Map();
    const take = async (label: string) => {
      for (const view of views) {
        const name = [machine, label, view.replaceAll(/[/:]/g, '_')].filter(Boolean).join('-');
        const fixed = view === 'side' ? [950, 60, 1400, 0, -35, -80] : view.includes('/') && !view.startsWith('eye:') ? view.split('/').map(Number) : null;
        if (view.startsWith('eye:')) {
          await page.evaluate(async (at) => {
            document.body.dataset.shotView = '';
            const bridge = '/src/ui/bridge.ts';
            (await import(/* @vite-ignore */ bridge)).actions.setView('focus');
            const cab = (window as unknown as Held).__cab;
            const [yaw, pitch, zoom, x, y] = at;
            Object.assign(cab.control, { yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180, zoom: zoom || 1, x: x || 0, y: y || 0 });
            cab.aim();
          }, view.slice(4).split('/').map(Number));
          await pass(page, 50);
        } else if (view === 'tray') {
          // the player's look down into the tray (1・3号機), as from the tray button
          await page.evaluate(() => window.dispatchEvent(new CustomEvent('rs-camera', { detail: 'tray' })));
          await pass(page, 1200);
        } else if (!fixed && view !== (await page.evaluate(() => document.body.dataset.shotView))) {
          await page.evaluate(async (view) => {
            document.body.dataset.shotView = view;
            const bridge = '/src/ui/bridge.ts'; // the page's own copy, not a file of this tool
            (await import(/* @vite-ignore */ bridge)).actions.setView(view);
          }, view);
          await pass(page, opt.page ? 600 : 50); // the cabinet glides clear of the controls
        }
        if (opt.page && !fixed) {
          pictures.set(name, await page.screenshot({ animations: 'disabled' }));
          continue;
        }
        const png = await page.evaluate((to) => {
          const cab = (window as unknown as Held).__cab;
          const { camera } = cab;
          if (to) {
            camera.position.set(to[0], to[1], to[2]);
            camera.lookAt(to[3], to[4], to[5]);
          }
          cab.renderer.render(cab.scene, camera);
          const url = cab.renderer.domElement.toDataURL();
          if (to) cab.aim();
          return url.split(',')[1];
        }, fixed);
        pictures.set(name, Buffer.from(png, 'base64'));
      }
    };
    const film = opt.film && who === machine ? await startFilm(page, machine) : null;
    const wait = (ms: number) => (film ? film.pass(ms) : pass(page, ms));
    for (const step of opt.play.split(/\s+/).filter(Boolean)) {
      if (!step.startsWith('+')) film?.note(step);
      if (/^\+\d+$/.test(step)) await wait(Number(step.slice(1)));
      else if (step.startsWith('shot:')) await take(step.slice(5));
      else if (step === 'auto') {
        await page.evaluate(async () => {
          const bridge = '/src/ui/bridge.ts';
          (await import(/* @vite-ignore */ bridge)).actions.toggleAuto();
        });
      } else if (step.startsWith('down:') || step.startsWith('up:')) {
        const [how, key] = step.split(':');
        await (how === 'down' ? page.keyboard.down(key) : page.keyboard.up(key));
        await wait(1000 / 60);
      } else if (step.startsWith('slide:')) {
        const [, name, by] = step.split(':');
        const [dx, dy] = by.split('/').map(Number);
        const steps = 12;
        for (let i = 0; i <= steps + 1; i++) {
          const type = i === 0 ? 'pointerdown' : i > steps ? 'pointerup' : 'pointermove';
          await page.evaluate(({ name, type, dx, dy }) => {
            const { scene, camera, renderer } = (window as unknown as Held).__cab;
            const p = scene.getObjectByName(name)!.getWorldPosition(camera.position.clone()).project(camera);
            const r = renderer.domElement.getBoundingClientRect();
            const at = { clientX: r.left + ((p.x + 1) / 2) * r.width + dx, clientY: r.top + ((1 - p.y) / 2) * r.height + dy };
            renderer.domElement.dispatchEvent(new PointerEvent(type, { ...at, pointerId: 1, isPrimary: true, bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1 }));
          }, { name, type, dx: (dx * Math.min(i, steps)) / steps, dy: (dy * Math.min(i, steps)) / steps });
          await wait(1000 / 60);
        }
      } else if (step.startsWith('tap:')) {
        const hit = await page.evaluate((name) => {
          const { scene, camera, renderer } = (window as unknown as Held).__cab;
          const part = scene.getObjectByName(name);
          if (!part) return false;
          const p = part.getWorldPosition(camera.position.clone()).project(camera);
          const r = renderer.domElement.getBoundingClientRect();
          const at = { pointerId: 1, isPrimary: true, bubbles: true, button: 0, clientX: r.left + ((p.x + 1) / 2) * r.width, clientY: r.top + ((1 - p.y) / 2) * r.height };
          for (const type of ['pointerdown', 'pointerup']) renderer.domElement.dispatchEvent(new PointerEvent(type, { ...at, buttons: type === 'pointerdown' ? 1 : 0 }));
          return true;
        }, step.slice(4));
        if (!hit) throw Error(`no part is named ${step.slice(4)}`);
        await wait(1000 / 60);
      } else {
        await page.keyboard.press(step);
        await wait(1000 / 60);
      }
    }
    await film?.end();
    await take('');
    if (opt.time) {
      const t = await page.evaluate(() => {
        const { renderer, scene, camera } = (window as unknown as Held).__cab;
        const clock = (window as unknown as { __clock: () => number }).__clock;
        const gl = renderer.getContext();
        const times: number[] = [];
        for (let i = 0; i < 64; i++) {
          const start = clock();
          renderer.render(scene, camera);
          gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          if (i >= 3) times.push(clock() - start);
        }
        times.sort((a, b) => a - b);
        return { median: +times[30].toFixed(2), p95: +times[57].toFixed(2), calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
      });
      console.log(who, 'time', JSON.stringify(t));
    }
    if (opt.eval) {
      const value = await page.evaluate((code) => {
        Object.assign(window, { cab: (window as unknown as Held).__cab });
        return (0, eval)(code);
      }, opt.eval);
      console.log(who, value);
    }
    return pictures;
  } finally {
    await context.close();
  }
}

/** how many pixels differ, by how much at most (of 255), and before | after | difference side by side */
async function compare(page: Page, before: Buffer, after: Buffer) {
  return page.evaluate(async (files) => {
    const [a, b] = await Promise.all(files.map(async (f) => createImageBitmap(await (await fetch(`data:image/png;base64,${f}`)).blob())));
    const [w, h] = [Math.max(a.width, b.width), Math.max(a.height, b.height)];
    const c = Object.assign(document.createElement('canvas'), { width: w * 3, height: h });
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(a, 0, 0);
    g.drawImage(b, w, 0);
    const [x, y] = [g.getImageData(0, 0, w, h).data, g.getImageData(w, 0, w, h)];
    let pixels = 0;
    let most = 0;
    const box = [w, h, 0, 0];
    for (let i = 0; i < x.length; i += 4) {
      const d = Math.max(...[0, 1, 2, 3].map((k) => Math.abs(x[i + k] - y.data[i + k])));
      const p = i / 4;
      if (d) {
        pixels++;
        most = Math.max(most, d);
        box[0] = Math.min(box[0], p % w);
        box[1] = Math.min(box[1], Math.floor(p / w));
        box[2] = Math.max(box[2], p % w);
        box[3] = Math.max(box[3], Math.floor(p / w));
      }
      // faint differences are made visible, and the unchanged picture stays as a dim ground
      const ground = (x[i] + x[i + 1] + x[i + 2]) / 12;
      y.data.set([d ? 90 + Math.min(165, d * 4) : ground, ground, ground, 255], i);
    }
    g.putImageData(y, w * 2, 0);
    return { pixels, most, box, png: c.toDataURL().split(',')[1] };
  }, [before, after].map((x) => x.toString('base64')));
}

/** how far two pictures lie apart on the whole: by pixel, without their fine detail, and in the mean of each colour */
async function apart(page: Page, one: Buffer, other: Buffer) {
  return page.evaluate(async (files) => {
    const read = async (scale: number) => Promise.all(files.map(async (f) => {
      const p = await createImageBitmap(await (await fetch(`data:image/png;base64,${f}`)).blob());
      const c = new OffscreenCanvas(Math.round(p.width / scale), Math.round(p.height / scale));
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(p, 0, 0, c.width, c.height);
      return g.getImageData(0, 0, c.width, c.height).data;
    }));
    const far = ([a, b]: Uint8ClampedArray[]) => {
      let [sum, n] = [0, 0];
      const shift = [0, 0, 0];
      for (let i = 0; i < Math.min(a.length, b.length); i += 4) for (let k = 0; k < 3; k++) (sum += Math.abs(a[i + k] - b[i + k]), (shift[k] += b[i + k] - a[i + k]), n++);
      return { mean: sum / n, shift: shift.map((x) => (x * 3) / n) };
    };
    const [full, small] = [far(await read(1)), far(await read(8))];
    return { all: full.mean, soft: small.mean, shift: full.shift };
  }, [one, other].map((x) => x.toString('base64')));
}

/**
 * The pictures of another commit, from a copy of its files with this checkout's node_modules. They are
 * the same every time, so they are kept until this tool or the options change.
 */
async function shootCommit(browser: Browser, ref: string): Promise<Pictures> {
  const sha = execFileSync('git', ['rev-parse', '--verify', `${ref}^{commit}`], { encoding: 'utf8' }).trim();
  const { machines: _, base: __, port: ___, eval: ____, ...same } = opt;
  const tools = await Promise.all(['tools/shot.ts', 'tools/browser.ts'].map((f) => readFile(f, 'utf8')));
  const key = createHash('sha256').update(JSON.stringify([same, process.env.SOFT, browser.version(), tools])).digest('hex').slice(0, 12);
  const kept = `out/shot/.base/${sha}-${key}`;
  const missing = machines.filter((m) => !existsSync(`${kept}/${m}`));
  if (missing.length) {
    const root = `${tmpdir()}/reel-sim-base/${sha}-${process.pid}`;
    mkdirSync(root, { recursive: true });
    execFileSync('tar', ['-x', '-C', root], { input: execFileSync('git', ['archive', sha], { maxBuffer: 1e9 }) });
    symlinkSync(`${process.cwd()}/node_modules`, `${root}/node_modules`);
    const server = await startServer({ root, configFile: `${root}/vite.config.ts`, cacheDir: `${root}/.vite`, server: { fs: { strict: false } } });
    try {
      await each(missing, async (m) => {
        const pictures = await shoot(browser, server.origin, m, `${m} (${ref})`);
        if (process.exitCode) return; // a page that failed is not kept
        mkdirSync(`${kept}/${m}.part`, { recursive: true });
        for (const [name, png] of pictures) await writeFile(`${kept}/${m}.part/${name}.png`, png);
        renameSync(`${kept}/${m}.part`, `${kept}/${m}`);
      });
    } finally {
      await server.close();
      rmSync(root, { recursive: true, force: true });
    }
  }
  const all: Pictures = new Map();
  for (const m of machines) if (existsSync(`${kept}/${m}`)) for (const f of readdirSync(`${kept}/${m}`)) all.set(f.slice(0, -4), await readFile(`${kept}/${m}/${f}`));
  return all;
}

const t0 = performance.now();
const machines = opt.machines.split(',');
const [server, browser] = await Promise.all([devServer(), launch()]);
try {
  const current = () => each(machines, (m) => shoot(browser, server.origin, m, m)).then((all) => new Map(all.flatMap((p) => [...p])));
  const [now, base] = opt.time
    ? [await current(), opt.base ? await shootCommit(browser, opt.base) : null]
    : await Promise.all([current(), opt.base ? shootCommit(browser, opt.base) : null]);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const page = base && (await browser.newPage());
  for (const [name, png] of now) {
    await writeFile(`${dir}/${name}.png`, png);
    const before = base?.get(name);
    if (opt.against && name === [...now.keys()][0]) {
      const other = await browser.newPage();
      const d = await compare(other, await readFile(opt.against), png);
      const mean = await apart(other, await readFile(opt.against), png);
      await writeFile(`${dir}/${name}.against.png`, Buffer.from(d.png, 'base64'));
      console.log(`${dir}/${name}.against.png  mean difference ${mean.all.toFixed(1)}/255, ${mean.soft.toFixed(1)} after blurring by 8 px, colours off by ${mean.shift.map((x) => x.toFixed(1)).join(' ')}`);
    }
    if (!before) console.log(`${dir}/${name}.png${base ? '  has nothing to compare with' : ''}`);
    else {
      const d = await compare(page!, before, png);
      // the GPU rounds up to some thirty scattered pixels differently from run to run; a faint change over an area counts
      if (d.pixels <= 100 && d.most <= 3) console.log(`${dir}/${name}.png  same`);
      else {
        process.exitCode ||= 1;
        await writeFile(`${dir}/${name}.diff.png`, Buffer.from(d.png, 'base64'));
        console.log(`${dir}/${name}.diff.png  ${d.pixels} px differ, by ${d.most}/255 at most, within x ${d.box[0]}–${d.box[2]}, y ${d.box[1]}–${d.box[3]}`);
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
}
console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`);
