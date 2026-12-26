/**
 * Frame pacing on a real iPhone, driven over USB by Safari's own WebDriver (docs/research/rendering.md).
 *   safaridriver -p 4790 &      (iPhone: 設定 → アプリ → Safari → 詳細 → リモートオートメーション)
 *   node tools/phone.ts <https origin> <label> <m1,m2:aim,…> [seconds]
 * A case is a machine and a view: aim, full or counter (the close-up without one), and `:cash` to pay the credit out
 * into the tray first (machines with a tray), so the medal physics runs. Keep the phone awake and untouched.
 * `p1:<view>:turn` turns the machine all the while, as a finger does.
 * p1 (a pachinko machine) plays with full trays, the handle held and holds coming in, and is then asked for its proof, the number that must be the same
 * on every device (docs/specs/pachinko.md); the time beside it is what 300 s of play take.
 * AT="<js>" starts each case just before the first game for which this is true (as --at of tools/shot.ts), on the origin's own
 * storage; the save is removed at the end.
 * With more than one phone paired, PHONE=<its name> picks one; the name of the phone used is printed first.
 * It does not start while another program on this Mac may be using a phone (tests of xcodebuild, devicectl). When a case ends without a result, it
 * says whether the page was loaded anew or only the answer was lost, and measures that case once more.
 * What the canvas shows after each case of p1 is kept as out/phone/<label>-<case>.png.
 * QUERY="&graphics=light" is added to the address of each case.
 * Only https origins: Safari runs plain http pages many times slower. Compare versions by taking turns,
 * because a warm phone is slower than a cool one. Results are appended to out/phone.jsonl.
 */
import { execFileSync } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { saveBefore, type SceneGame } from './scene.ts';

const [origin, label, cases, seconds = '40'] = process.argv.slice(2);
if (!origin?.startsWith('https://') || !cases) throw Error('usage: node tools/phone.ts <https origin> <label> <cases> [seconds]');
const call = async (method: string, path: string, body?: unknown) => {
  const r = await fetch(`http://localhost:${process.env.DRIVER_PORT ?? 4790}${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) });
  const { value } = (await r.json()) as { value: any };
  if (!r.ok) throw Error(`${path}: ${value?.message}`);
  return value;
};

/** others who drive a phone from this Mac: two at once end each other's session */
const busy = () =>
  execFileSync('ps', ['-axo', 'pid=,command='], { encoding: 'utf8', maxBuffer: 1 << 26 })
    .split('\n')
    .filter((l) => /^\s*\d+ (\S*\/)?(xcodebuild\s.*\stest(-without-building)?\b|devicectl\s)/.test(l))
    .map((l) => l.trim().slice(0, 120));
if (busy().length) throw Error(`the phone is in use:\n${busy().join('\n')}`);

/** runs in the page */
async function measure(view: string, secs: number, cash: boolean) {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const page = window as unknown as { __games?: () => number; __pace?: { step: number } };
  for (let i = 0; i < 300 && !page.__games; i++) await wait(100);
  document.getElementById('notice')?.remove();
  await wait(2500);
  // a first visit asks to measure the display
  for (let i = 0; i < 30 && !document.querySelector('[aria-label^=視点]'); i++) {
    [...document.querySelectorAll('button')].find((b) => b.textContent === '測らずに始める')?.click();
    await wait(100);
  }
  const names = () => [...document.querySelectorAll('button')].map((b) => b.getAttribute('aria-label') || b.textContent || '');
  for (let i = 0; i < 50 && !names().some((n) => n.startsWith('視点')); i++) await wait(100);
  if (view && !names().some((n) => n.startsWith('視点'))) throw Error(`no key for the view among: ${names().join(' / ')}`);
  const button = (name: string) => [...document.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') || b.textContent || '').startsWith(name))!;
  // the aiming view is remembered from the run before
  button('目押しの視点から戻る')?.click();
  await wait(300);
  if (view === 'aim') button('目押しの視点に').click();
  else if (view) {
    button('視点').click();
    await wait(300);
    [...document.querySelectorAll<HTMLElement>('[role=radio]')].find((b) => b.textContent === (view === 'full' ? '全体' : '台上'))!.click();
  }
  await wait(500);
  const raf = window.requestAnimationFrame.bind(window);
  const gaps: number[] = [];
  const work: number[] = [];
  let last = 0;
  window.requestAnimationFrame = (draw) =>
    raf((t) => {
      const t0 = performance.now();
      if (last) gaps.push(t - last);
      last = t;
      draw(t);
      work.push(performance.now() - t0);
    });
  if (cash) {
    // 精算: the credit drops into the tray one medal at a time, and is inserted again as the games need it
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p' }));
    await wait(60);
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'p' }));
    await wait(300);
  }
  const before = page.__games!();
  // keys rather than オート, which the aiming view turns off
  const end = performance.now() + secs * 1000;
  while (performance.now() < end)
    for (const [key, ms] of [[' ', 500], ['j', 250], ['k', 250], ['l', 450]] as const) {
      // let go again: a held stop button keeps the others from stopping their reels
      window.dispatchEvent(new KeyboardEvent('keydown', { key }));
      await wait(60);
      window.dispatchEvent(new KeyboardEvent('keyup', { key }));
      await wait(ms - 60);
    }
  window.requestAnimationFrame = raf;
  const stat = (a: number[]) => {
    const s = [...a].sort((x, y) => x - y);
    return [0.5, 0.95, 0.99, 1].map((k) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * k))] * 10) / 10);
  };
  const thirds = [0, 1, 2].map((k) => {
    const a = gaps.slice((gaps.length * k) / 3, (gaps.length * (k + 1)) / 3);
    return Math.round((1000 * a.length) / a.reduce((x, y) => x + y, 0));
  });
  return { fps: thirds, latePct: Math.round((gaps.filter((g) => g > 12.5).length / gaps.length) * 1000) / 10, gap: stat(gaps), js: stat(work), games: page.__games!() - before, step: page.__pace?.step };
}

/** runs in the page of a pachinko machine: balls in the trays and in the air, and the LCD never at rest */
async function watch(view: string, secs: number, turning: boolean) {
  type Trays = { set(upper: number, lower: number): void; settle(): void };
  type Table = { purse: { s: { upper: number; lower: number } }; game: { enter(at: string): void; s: { held: unknown[][]; shot: number } } };
  const { __table: table, __trays: trays, __cab: cab, __hands: hands, __pace: pace } = window as unknown as { __table: Table; __trays: Trays; __cab: { setView(v: string): void; control: { orbit(x: number, y: number): void }; aim(): void; photo?: { still?: { scale: number; drawn: object } } }; __hands: { turnTo(deg: number): void }; __pace?: { step: number } };
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  document.getElementById('notice')?.remove();
  if (view) cab.setView(view);
  const { s } = table.purse;
  [s.upper, s.lower] = [200, 120];
  trays.set(200, 120);
  trays.settle();
  // the handle sets the power anew in every frame
  hands.turnTo(52);
  const hold = setInterval(() => table.game.s.held[0].length < 3 && table.game.enter('heso'), 500);
  await wait(4000);
  let way = 0;
  const turn = turning ? setInterval(() => ((way += 0.05), cab.control.orbit(6 * Math.cos(way), 0.6 * Math.sin(way * 1.7)), cab.aim()), 8) : 0;
  const raf = window.requestAnimationFrame.bind(window);
  const gaps: number[] = [];
  const work: number[] = [];
  /** the long ones: when, how long, and how much of it the page itself was at work in the frame before */
  const long: [number, number, number][] = [];
  const steps: number[] = [];
  let last = 0;
  const from = performance.now();
  window.requestAnimationFrame = (draw) =>
    raf((t) => {
      const t0 = performance.now();
      if (last) {
        gaps.push(t - last);
        if (t - last > 40) long.push([Math.round(t - from), Math.round(t - last), Math.round(work[work.length - 1])]);
      }
      last = t;
      draw(t);
      work.push(performance.now() - t0);
    });
  for (let i = 0; i < secs; i++) {
    await wait(1000);
    steps.push(pace?.step ?? 0);
  }
  window.requestAnimationFrame = raf;
  clearInterval(hold);
  clearInterval(turn);
  hands.turnTo(0);
  const stat = (a: number[]) => {
    const o = [...a].sort((x, y) => x - y);
    return [0.5, 0.95, 0.99, 1].map((k) => Math.round(o[Math.min(o.length - 1, Math.floor(o.length * k))] * 10) / 10);
  };
  const thirds = [0, 1, 2].map((k) => {
    const a = gaps.slice((gaps.length * k) / 3, (gaps.length * (k + 1)) / 3);
    return Math.round((1000 * a.length) / a.reduce((x, y) => x + y, 0));
  });
  return { fps: thirds, latePct: Math.round((gaps.filter((g) => g > 12.5).length / gaps.length) * 1000) / 10, gap: stat(gaps), js: stat(work), long, steps: steps.join(''), shot: table.game.s.shot, still: cab.photo?.still && { scale: cab.photo.still.scale, ...cab.photo.still.drawn } };
}

const { sessionId, capabilities } = await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'Safari', platformName: 'iOS', ...(process.env.PHONE ? { 'safari:deviceName': process.env.PHONE } : {}) } } });
const at = `/session/${sessionId}`;
console.log(`# ${capabilities['safari:deviceName']}, iOS ${capabilities['safari:platformVersion']}`);
try {
  await call('POST', `${at}/timeouts`, { script: 600000, pageLoad: 120000 });
  mkdirSync('out/phone', { recursive: true });
  for (const one of cases.split(',')) {
    const [machine, view = '', extra] = one.split(':');
    const run = (script: string, args: unknown[] = []) => call('POST', `${at}/execute/sync`, { script, args });
    if (machine === 'p1') {
      await call('POST', `${at}/url`, { url: `${origin}/?m=p1&seed=31` });
      await call('POST', `${at}/execute/async`, { script: 'const done = arguments[0]; const look = () => (window.__proof ? done(true) : setTimeout(look, 100)); look();', args: [] });
      const pace = await call('POST', `${at}/execute/async`, { script: `const done = arguments[3]; (${watch})(arguments[0], arguments[1], arguments[2]).then(done, (e) => done(String(e)));`, args: [view, Number(seconds), extra === 'turn'] });
      const line = JSON.stringify({ label, case: one, pace, result: [await run('return window.__proof()'), await run('return window.__proof()')] });
      console.log(line);
      appendFileSync('out/phone.jsonl', line + '\n');
      writeFileSync(`out/phone/${label}-${one.replaceAll(':', '-')}.png`, Buffer.from((await run('const { renderer: r, scene, camera } = window.__cab; r.render(scene, camera); return r.domElement.toDataURL()')).split(',')[1], 'base64'));
      continue;
    }
    if (process.env.AT) {
      const want = (0, eval)(`(g) => (${process.env.AT})`) as (g: SceneGame) => boolean;
      await call('POST', `${at}/url`, { url: `${origin}/robots.txt` });
      await run('localStorage.setItem(arguments[0], arguments[1])', [`rs.session.${machine}`, JSON.stringify(saveBefore(machine, 31, 6, want).save)]);
    }
    let result: unknown = null;
    for (let turn = 0; turn < 2 && result === null; turn++) {
      await call('POST', `${at}/url`, { url: `${origin}/?m=${machine}&seed=31&set=6&wait=0${process.env.QUERY ?? ""}` });
      await run('window.__measured = true');
      result = await call('POST', `${at}/execute/async`, {
        script: `const done = arguments[3]; (${measure})(arguments[0], arguments[1], arguments[2]).then(done, (e) => done(String(e)));`,
        args: [view, Number(seconds), extra === 'cash'],
      });
      if (result === null) {
        const same = await run('return window.__measured === true');
        console.log(`# ${one}: no result at ${new Date().toISOString()}; ${same ? 'the page is still the same one' : 'the page was loaded anew'}; in use by others: ${busy().join(' / ') || 'none'}`);
      }
    }
    const line = JSON.stringify({ label, case: one, result });
    console.log(line);
    if (process.env.AT) await run('localStorage.removeItem(arguments[0])', [`rs.session.${machine}`]);
    appendFileSync('out/phone.jsonl', line + '\n');
  }
} finally {
  await call('DELETE', at);
}
