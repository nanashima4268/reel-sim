/**
 * Plays a long session on auto, much faster than real time, and looks for errors, sounds that never end and clipping.
 * Server and browser: tools/browser.ts.
 *   node tools/day-run.ts <m1|m2|m3> [--games 8000] [--rate 44100] [--step 12] [--query "seed=1&set=4"] [--level 10] [--music 7]
 * The page runs its own code. Only its clocks are replaced (performance.now, Date.now, timers, animation frames), Math.random is
 * seeded, and the AudioContext is an offline one that stops at every frame, so the sound is what the machine really sends out, after
 * the limiter. One picture in 40 is really drawn. The rendered sound stays in memory (4 bytes a sample): a whole day fits only
 * at a low rate (--rate 8000 --step 2: 10 to 16 minutes), which is right for what sounds when; for the level use 44100 and --games 1000.
 * Writes out/day/<machine>-<rate>.json and prints the summary. Exits 1 when something was found.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { devServer, launch } from './browser.ts';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: { games: { type: 'string', default: '8000' }, rate: { type: 'string', default: '44100' }, step: { type: 'string', default: '12' }, query: { type: 'string', default: 'seed=1&set=4' }, level: { type: 'string', default: '10' }, music: { type: 'string', default: '7' }, port: { type: 'string' } },
});
const machine = positionals[0] ?? 'm1';
const games = Number(opt.games);

interface Source { id: number; name: string; loop: boolean; at: number; until: number; ended: number }
interface Found { game: number; t: number; what: string }
interface Day {
  now: number;
  frames: number;
  pending: number;
  sources: Map<number, Source>;
  counts: Record<string, number>;
  found: Found[];
  most: number;
  peak: number;
  over: number;
  loud: { t: number; peak: number; with: string[] }[];
  scenes: Record<string, number>;
  scene: string;
  sceneAt: number;
  playing: boolean;
  /** quarter seconds in a row that were not a number */
  nan: number;
}

/** runs in the page before its own code */
function install({ rate, step, seconds }: { rate: number; step: number; seconds: number }) {
  const w = window as unknown as Record<string, unknown>;
  const day: Day = { now: 1000, frames: 0, pending: 0, sources: new Map(), counts: {}, found: [], most: 0, peak: 0, over: 0, loud: [], scenes: {}, scene: 'none', sceneAt: 0, playing: false, nan: 0 };
  w.__day = day;
  const games = () => (w.__games as (() => number) | undefined)?.() ?? 0;
  const report = (what: string) => day.found.length < 200 && day.found.push({ game: games(), t: Math.round(day.now), what });
  w.__report = report;

  // --- clocks
  const realTimeout = window.setTimeout.bind(window);
  const realClear = window.clearTimeout.bind(window);
  const epoch = 1767225600000;
  performance.now = () => day.now;
  Date.now = () => epoch + day.now;
  let ids = 1e6;
  const timers = new Map<number, { at: number; run: () => void; every?: number }>();
  const frames = new Map<number, FrameRequestCallback>();
  w.setTimeout = (f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => {
    // the painter of the data counter works in real time; its 10 s guard must too
    if (ms === 10000) return realTimeout(f, ms, ...a);
    timers.set(++ids, { at: day.now + ms, run: () => f(...a) });
    return ids;
  };
  w.setInterval = (f: () => void, ms = 0) => (timers.set(++ids, { at: day.now + ms, run: f, every: Math.max(1, ms) }), ids);
  w.clearTimeout = w.clearInterval = (id: number) => (timers.delete(id) ? undefined : realClear(id));
  window.requestAnimationFrame = (f) => (frames.set(++ids, f), ids);
  window.cancelAnimationFrame = (id) => void frames.delete(id);
  let x = 0x2545f491;
  Math.random = () => ((x ^= x << 13), (x ^= x >>> 17), (x ^= x << 5), (x >>> 0) / 4294967296);

  const advance = (ms: number) => {
    day.now += ms;
    day.frames++;
    for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) {
      if (t.at > day.now || !timers.has(id)) continue;
      if (t.every) t.at = day.now + t.every;
      else timers.delete(id);
      t.run();
    }
    const now = [...frames.values()];
    frames.clear();
    for (const f of now) f(day.now);
  };

  // --- which file a buffer came from; nothing moves on while one is loading
  const nameOf = new WeakMap<object, string>();
  const realFetch = window.fetch.bind(window);
  window.fetch = async (...a: Parameters<typeof fetch>) => {
    const url = String(a[0] instanceof Request ? a[0].url : a[0]);
    if (!url.includes('/sounds/')) return realFetch(...a);
    day.pending++;
    try {
      const r = await realFetch(...a);
      const read = r.arrayBuffer.bind(r);
      r.arrayBuffer = async () => {
        const b = await read();
        nameOf.set(b, url.replace(/.*\/sounds\/|\.mp3.*/g, ''));
        return b;
      };
      return r;
    } finally {
      realTimeout(() => day.pending--, 30);
    }
  };

  // --- the sound, rendered as fast as the page can follow
  const dt = (128 * step) / rate;
  let audio: OfflineAudioContext | null = null;
  let sid = 0;
  /** what is heard in the quarter second before t */
  const sounding = (t: number) => [...day.sources.values()].filter((s) => s.at < t && s.until > t - 0.3).map((s) => `${s.name}@${s.at.toFixed(2)}`);
  const watch = (src: AudioScheduledSourceNode, ctx: OfflineAudioContext) => {
    const s: Source = { id: ++sid, name: src instanceof OscillatorNode ? 'motor' : '', loop: false, at: Infinity, until: Infinity, ended: 0 };
    const start = src.start.bind(src) as (...a: number[]) => void;
    const stop = src.stop.bind(src);
    const length = () => (src instanceof AudioBufferSourceNode && src.buffer && !src.loop ? src.buffer.duration / src.playbackRate.value : Infinity);
    src.start = (...a: number[]) => {
      if (src instanceof AudioBufferSourceNode) {
        s.name = (src.buffer && nameOf.get(src.buffer)) || 'medals';
        s.loop = src.loop;
      }
      s.at = Math.max(ctx.currentTime, a[0] ?? 0);
      s.until = s.at + length();
      day.counts[s.name] = (day.counts[s.name] ?? 0) + 1;
      day.sources.set(s.id, s);
      day.most = Math.max(day.most, day.sources.size);
      start(...a);
    };
    src.stop = (t = 0) => {
      s.until = Math.min(s.at + length(), Math.max(ctx.currentTime, t));
      stop(t);
    };
    src.addEventListener('ended', () => day.sources.delete(s.id));
  };
  w.AudioContext = function () {
    const ctx = new OfflineAudioContext(1, Math.ceil(seconds * rate), rate);
    audio = ctx;
    const go = ctx.resume.bind(ctx);
    const halt = ctx.suspend.bind(ctx);
    ctx.resume = ctx.suspend = async () => undefined;
    const decode = ctx.decodeAudioData.bind(ctx);
    ctx.decodeAudioData = (async (b: ArrayBuffer) => {
      const name = nameOf.get(b) ?? '?';
      day.pending++;
      try {
        const buf = await decode(b);
        nameOf.set(buf, name);
        return buf;
      } finally {
        realTimeout(() => day.pending--, 30);
      }
    }) as typeof ctx.decodeAudioData;
    const source = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => ((n) => (watch(n, ctx), n))(source());
    const osc = ctx.createOscillator.bind(ctx);
    ctx.createOscillator = () => ((n) => (watch(n, ctx), n))(osc());
    day.playing = true;
    const code = `registerProcessor('tap', class extends AudioWorkletProcessor {
      constructor() { super(); this.n = 0; this.p = 0; this.o = 0; }
      process([i]) { for (const c of i) for (const v of c) { const a = v < 0 ? -v : v; if (a > 1) this.o++; if (a > this.p || a !== a) this.p = a; }
        if (++this.n % ${Math.max(1, Math.round((0.25 * rate) / 128))} === 0) { this.port.postMessage([currentTime, this.p, this.o]); this.p = this.o = 0; } return true; } });`;
    void ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))).then(async () => {
      const tap = new AudioWorkletNode(ctx, 'tap');
      tap.port.onmessage = ({ data: [t, peak, over] }: MessageEvent<number[]>) => {
        if (peak !== peak && !(day.nan++)) report(`the sound is not a number (0.25 s to ${t.toFixed(2)}) with ${sounding(t)}`);
        if (peak === peak) day.nan = 0;
        day.peak = Math.max(day.peak, peak);
        day.over += over;
        if (over) day.loud.push({ t, peak, with: sounding(t) });
      };
      (w.__limiter as AudioNode | undefined)?.connect(tap);
      tap.connect(ctx.destination);
      let k = 1;
      const pump = async () => {
        while (day.pending > 0) await new Promise((r) => realTimeout(r, 5));
        advance(dt * 1000);
        check();
        // give answers from workers and finished promises their turn
        if (day.frames % 64 === 0) await new Promise((r) => realTimeout(r));
        if (++k * dt >= seconds - 1) day.playing = false;
        else void halt(k * dt).then(pump);
        void go();
      };
      void halt(dt).then(pump);
      void ctx.startRendering();
    });
    return ctx;
  } as unknown;
  const connect = AudioNode.prototype.connect as (this: AudioNode, ...a: unknown[]) => AudioNode;
  (AudioNode.prototype as { connect: unknown }).connect = function (this: AudioNode, ...a: unknown[]) {
    if (this instanceof DynamicsCompressorNode && a[0] === this.context.destination) w.__limiter = this;
    return connect.apply(this, a);
  };

  // --- what must hold at every moment
  const told = new Set<number>();
  let lastGame = 0;
  let lastAt = 0;
  const check = () => {
    if (!audio || day.frames % 20) return;
    const t = audio.currentTime;
    let music = 0;
    const playing: string[] = [];
    for (const s of day.sources.values()) {
      const bgm = s.name.startsWith('music/');
      // still there a second after its end
      if (!told.has(s.id) && t > s.until + 1) (told.add(s.id), report(`${s.name} did not end`));
      if (bgm && s.until === Infinity) (music++, playing.push(s.name));
      if (!told.has(s.id) && s.loop && !bgm && s.until === Infinity && t > s.at + 60) (told.add(s.id), report(`${s.name} loops for over a minute`));
      if (!told.has(s.id) && s.name === 'motor' && t > s.at + 60) (told.add(s.id), report('the motor runs for over a minute'));
    }
    if (music > 1) report(`two pieces of music: ${playing}`);
    const scene = playing[0] ?? 'none';
    day.scenes[scene] = (day.scenes[scene] ?? 0) + 20 * dt;
    if (day.sources.size > 200) report('over 200 sounds at once');
    const g = games();
    if (g !== lastGame) ((lastGame = g), (lastAt = t));
    else if (t - lastAt > 60 && !w.__finished) ((lastAt = t), report('no new game for a minute'));
  };

  // before the first press there is no sound: frames go by at about the usual rate
  const idle = () => {
    if (!day.playing) (advance(17), realTimeout(idle, 4));
  };
  realTimeout(idle, 0);
}

await mkdir('out/day', { recursive: true });
const seconds = games * 5.2 + 60;
const [server, browser] = await Promise.all([devServer(), launch(['--autoplay-policy=no-user-gesture-required', '--js-flags=--max-old-space-size=8192'])]);
const errors: string[] = [];
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 1000 } });
  page.on('pageerror', (e) => errors.push(`page error: ${e.message}`));
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && errors.push(`${m.type()}: ${m.text()}`));
  await page.addInitScript(install, { rate: Number(opt.rate), step: Number(opt.step), seconds });
  await page.addInitScript((v) => (localStorage.setItem('rs.sound', JSON.stringify({ v: 1, ...v })), localStorage.setItem('rs.notice', '1')), { level: Number(opt.level), music: Number(opt.music) });
  await page.goto(`${server.origin}/?m=${machine}&${opt.query}`);
  await page.waitForFunction(() => '__games' in window && !document.getElementById('loading'), undefined, { polling: 100 });
  await page.evaluate(() => {
    const r = (window as unknown as { __cab: { renderer: { render: (...a: unknown[]) => void } } }).__cab.renderer;
    const draw = r.render.bind(r);
    let n = 0;
    r.render = (...a) => void (n++ % 40 === 0 && draw(...a));
  });
  const t0 = Date.now();
  await page.getByRole('button', { name: /オート/ }).first().click();
  let told = 0;
  for (;;) {
    await new Promise((r) => setTimeout(r, 1000));
    const [done, playing] = await page.evaluate(() => [(window as unknown as { __games: () => number }).__games(), (window as unknown as { __day: Day }).__day.playing] as const);
    if (Date.now() - told > 20000) (console.log(`${machine} ${done} games, ${Math.round((Date.now() - t0) / 1000)} s`), (told = Date.now()));
    if (done >= games || !playing) break;
  }
  // no more games, the last one is finished by hand: what still sounds after 15 s of the machine's time must be music only
  await page.getByRole('button', { name: /オート/ }).first().click();
  const end = await page.evaluate(async () => {
    const w = window as unknown as { __day: Day; __finished: boolean; __games: () => number; __report: (s: string) => void };
    w.__finished = true;
    const at = w.__day.now;
    let pressed = 0;
    const press = (key: string) => {
      const down = new KeyboardEvent('keydown', { key });
      Object.defineProperty(down, 'timeStamp', { value: w.__day.now });
      dispatchEvent(down);
      dispatchEvent(new KeyboardEvent('keyup', { key }));
    };
    // a MessageChannel, because the timers are the machine's
    while (w.__day.now < at + 15000 && w.__day.playing) await new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => r(); c.port2.postMessage(0); if (w.__day.now > at + 6000 + pressed * 500 && pressed < 3) press(String(++pressed)); });
    const left = [...w.__day.sources.values()].map((s) => s.name);
    return { ...w.__day, sources: undefined, left, games: w.__games(), hours: w.__day.now / 3.6e6 };
  });
  const lost = end.left.filter((n) => !n.startsWith('music/'));
  if (lost.length) end.found.push({ game: end.games, t: end.now, what: `still sounding 15 s after the last game: ${lost}` });
  if (end.over) end.found.push({ game: end.games, t: end.now, what: `${end.over} samples over 0 dBFS` });
  await writeFile(`out/day/${machine}-${opt.rate}.json`, JSON.stringify({ ...end, errors }, null, 1));
  console.log(`${machine}: ${end.games} games, ${end.hours.toFixed(1)} h of play in ${Math.round((Date.now() - t0) / 1000)} s; peak ${(20 * Math.log10(end.peak)).toFixed(1)} dBFS, over ${end.over}, most sounds at once ${end.most}`);
  console.log('music (s):', Object.entries(end.scenes).map(([k, v]) => `${k} ${Math.round(v)}`).join(', '), '| left:', end.left.join(', ') || 'nothing');
  console.log('sounds:', Object.entries(end.counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
  const kinds = new Map<string, number>();
  for (const f of [...end.found.map((f) => f.what), ...errors]) kinds.set(f, (kinds.get(f) ?? 0) + 1);
  for (const [k, n] of kinds) console.log(`FOUND ${n}x ${k}`);
  for (const l of end.loud.slice(0, 5)) console.log(`  ${(20 * Math.log10(l.peak)).toFixed(1)} dBFS at ${l.t.toFixed(1)} s with ${l.with}`);
  for (const f of end.found.slice(0, 10)) console.log('  game', f.game, 'at', (f.t / 1000).toFixed(1), 's:', f.what);
  if (kinds.size) process.exitCode = 1;
  else console.log('nothing found');
} finally {
  await browser.close();
  await server.close();
}
