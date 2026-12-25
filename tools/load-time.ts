/**
 * How long the site takes until it can be played, from served builds (docs/research/loading.md):
 *   npm run build && node tools/load-time.ts [dist ...]     several builds are measured in turn, for comparison
 *   --machines m1,m2,m3
 *   --cases first,again,restore   first: a new visitor, whose system has none of the shaders. again: a reload, everything kept by the service
 *                         worker. restore: a new visitor with --games games to replay. Default: first,again
 *   --net 4g              none, 4g (9 Mbit/s, 85 ms) or slow (1.6 Mbit/s, 150 ms). Files a worker asks for are not slowed
 *   --cpu 1               slows the page's thread down this many times
 *   --graphics full     full, light or lightest (src/front/graphics.ts)
 *   --runs 3              the median is printed, with the lowest and highest
 *   --trace               the page's own marks (performance.measure) and requests of the last run
 *   --profile             where the page's thread spent its time in the last run
 * Serves with HTTP/2, compression and the cache rules of the real host. Each run has a browser of its own.
 */
import type { BrowserContext, CDPSession } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:http';
import { createSecureServer } from 'node:http2';
import { tmpdir } from 'node:os';
import { extname, join, relative } from 'node:path';
import { parseArgs } from 'node:util';
import { brotliCompressSync, constants } from 'node:zlib';
import { launch } from './browser.ts';
import { saveBefore } from './scene.ts';
import { HALL, sessionKey } from '../src/machines/registry.ts';

const { values: opt, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    machines: { type: 'string', default: HALL.join(',') },
    cases: { type: 'string', default: 'first,again' },
    net: { type: 'string', default: '4g' },
    cpu: { type: 'string', default: '1' },
    runs: { type: 'string', default: '3' },
    graphics: { type: 'string', default: 'full' },
    games: { type: 'string', default: '3000' },
    trace: { type: 'boolean', default: false },
    profile: { type: 'boolean', default: false },
  },
});
const NETS: Record<string, [mbit: number, ms: number] | null> = { none: null, '4g': [9, 85], slow: [1.6, 150] };
if (!(opt.net in NETS)) throw Error(`unknown net: ${opt.net}`);
const net = NETS[opt.net];
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const TEXT = ['.html', '.js', '.css', '.json', '.svg', '.wasm'];

const keys = mkdtempSync(join(tmpdir(), 'rs-load-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '2', '-subj', '/CN=localhost', '-keyout', join(keys, 'k'), '-out', join(keys, 'c')], { stdio: 'ignore' });
const cert = { key: readFileSync(join(keys, 'k')), cert: readFileSync(join(keys, 'c')) };
rmSync(keys, { recursive: true });

async function serve(dir: string) {
  if (!existsSync(join(dir, 'index.html'))) throw Error(`${dir} is not a build`);
  const files = new Map<string, { body: Buffer; head: Record<string, string> }>();
  for (const e of readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const path = '/' + relative(dir, join(e.parentPath, e.name));
    const ext = extname(path);
    const raw = readFileSync(join(e.parentPath, e.name));
    const packed = TEXT.includes(ext);
    files.set(path, {
      body: packed ? brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: 4 } }) : raw,
      head: { 'content-type': TYPES[ext] ?? 'application/octet-stream', etag: `"${raw.length}-${path}"`, 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'public, max-age=0, must-revalidate', ...(packed && { 'content-encoding': 'br' }) },
    });
  }
  type Answer = { writeHead(code: number, head?: Record<string, string>): { end(body?: Buffer): void } };
  const answer = (q: { url?: string; headers: Record<string, unknown> }, r: Answer) => {
    const f = files.get(new URL(q.url!, 'https://x').pathname.replace(/\/$/, '/index.html'));
    if (!f) return void r.writeHead(404).end();
    if (q.headers['if-none-match'] === f.head.etag) return void r.writeHead(304, f.head).end();
    r.writeHead(200, f.head).end(f.body);
  };
  const h2 = createSecureServer({ ...cert, allowHTTP1: true }, (q, r) => answer(q, r as unknown as Answer));
  // a service worker is refused under a certificate of our own; what it has kept does not go over the network anyway
  const plain = createServer((q, r) => answer(q, r as unknown as Answer));
  await Promise.all([h2, plain].map((x) => new Promise<void>((r) => x.listen(0, r))));
  const port = (x: typeof h2 | typeof plain) => (x.address() as { port: number }).port;
  return { dir, base: `https://localhost:${port(h2)}`, plain: `http://localhost:${port(plain)}`, close: () => (h2.close(), plain.close()) };
}

/** the page tells when each step was reached: first paint of any kind, and playable */
const watch = () => {
  const w = window as unknown as { __at: Record<string, number>; __long: number[] };
  w.__at = {};
  w.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (w.__at[e.name] = e.startTime))).observe({ type: 'paint', buffered: true });
  new PerformanceObserver((l) => l.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ type: 'longtask', buffered: true });
  const seen = new MutationObserver(() => {
    if (!document.body || document.readyState === 'loading' || document.getElementById('loading')) return;
    w.__at.ready = performance.now();
    seen.disconnect();
  });
  seen.observe(document, { childList: true, subtree: true });
};
/** makes every shader of this run one the system has never seen: it keeps finished ones between browsers, which a new visitor has not */
const newShaders = (n: number) => {
  const p = WebGL2RenderingContext.prototype;
  const { createShader, shaderSource } = p;
  const fragments = new WeakSet<WebGLShader>();
  // asking the driver for a shader's kind would make the page wait for it
  p.createShader = function (kind) {
    const s = createShader.call(this, kind);
    if (s && kind === this.FRAGMENT_SHADER) fragments.add(s);
    return s;
  };
  p.shaderSource = function (shader, source) {
    const odd = fragments.has(shader) ? `if (gl_FragCoord.x < -${n}.0) discard;` : `if (gl_InstanceID < -${n}) gl_PointSize = 2.0;`;
    shaderSource.call(this, shader, source.replace(/void\s+main\s*\(\s*(void)?\s*\)\s*\{/, (m) => m + odd));
  };
};
interface Run {
  paint: number;
  ready: number;
  longest: number;
  bytes: number;
}
const slowDown = async (c: BrowserContext, cdp: CDPSession) => {
  await cdp.send('Network.enable');
  if (net) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: net[1], downloadThroughput: (net[0] * 1e6) / 8, uploadThroughput: (net[0] * 1e6) / 8 });
  if (+opt.cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +opt.cpu });
};

async function run(base: string, machine: string, kind: string, last: boolean): Promise<Run> {
  // a build made here may count visits, and ours are none
  const browser = await launch(['--ignore-certificate-errors', '--host-resolver-rules=MAP *.cloudflareinsights.com ~NOTFOUND']);
  try {
    const context = await browser.newContext({ viewport: { width: 1366, height: 850 }, ignoreHTTPSErrors: true });
    const save = kind === 'restore' ? JSON.stringify(saveOf(machine)) : null;
    await context.addInitScript(([key, save]) => {
      localStorage.setItem('rs.notice', '1');
      if (save) localStorage.setItem(key!, save);
    }, [sessionKey(machine), save]);
    await context.addInitScript(watch);
    if (kind === 'first') await context.addInitScript(newShaders, 1000 + Math.floor(Math.random() * 1e6));
    const page = await context.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    const cdp = await context.newCDPSession(page);
    const url = `${base}/?m=${machine}${save ? '' : '&seed=31&set=6'}&wait=0&graphics=${opt.graphics}`;
    const ready = () => page.waitForFunction(() => (window as unknown as { __at: Record<string, number> }).__at?.ready, undefined, { timeout: 180_000 });
    if (kind === 'again') {
      await page.goto(url);
      await ready();
      await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true), undefined, { timeout: 20_000 });
      await page.waitForTimeout(500);
    }
    await slowDown(context, cdp);
    let bytes = 0;
    cdp.on('Network.loadingFinished', (e) => (bytes += e.encodedDataLength));
    if (last && opt.profile) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
    }
    if (kind === 'again') await page.reload();
    else await page.goto(url);
    await ready();
    if (last && opt.profile) report((await cdp.send('Profiler.stop')).profile);
    const got = await page.evaluate(() => {
      const w = window as unknown as { __at: Record<string, number>; __long: number[] };
      return { paint: w.__at['first-contentful-paint'] ?? NaN, ready: w.__at.ready, longest: Math.max(0, ...w.__long) };
    });
    if (last && opt.trace) {
      const list = await page.evaluate(() => performance.getEntries().filter((e) => e.entryType === 'measure' || e.entryType === 'resource').map((e) => [e.entryType, e.name.replace(location.origin, ''), e.startTime, e.duration] as const));
      for (const [type, name, at, took] of list.sort((a, b) => a[2] - b[2])) if (at < got.ready) console.log(`${at.toFixed(0).padStart(7)} ${('+' + took.toFixed(0)).padStart(7)}  ${type === 'measure' ? '■ ' : ''}${name.slice(0, 100)}`);
    }
    return { ...got, bytes };
  } finally {
    await browser.close();
  }
}

/** time in functions: self, and with everything they called */
function report({ nodes, samples, timeDeltas }: { nodes: { id: number; callFrame: { functionName: string; url: string; lineNumber: number; columnNumber: number }; children?: number[] }[]; samples?: number[]; timeDeltas?: number[] }) {
  const own = new Map<number, number>();
  samples!.forEach((id, i) => own.set(id, (own.get(id) ?? 0) + timeDeltas![i] / 1000));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const self = new Map<string, number>();
  const total = new Map<string, number>();
  const name = ({ callFrame: f }: (typeof nodes)[number]) => `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}:${f.columnNumber}`;
  const walk = (id: number, above: Set<string>): number => {
    const n = byId.get(id)!;
    const k = name(n);
    const inside = new Set(above).add(k);
    const mine = own.get(id) ?? 0;
    let sum = mine;
    for (const c of n.children ?? []) sum += walk(c, inside);
    self.set(k, (self.get(k) ?? 0) + mine);
    if (!above.has(k)) total.set(k, (total.get(k) ?? 0) + sum);
    return sum;
  };
  walk(nodes[0].id, new Set());
  for (const [title, m] of [['self', self], ['total', total]] as const) {
    console.log(`--- ${title} (ms)`);
    for (const [k, ms] of [...m].sort((a, b) => b[1] - a[1]).slice(0, title === 'self' ? 25 : 60)) console.log(ms.toFixed(0).padStart(7), k);
  }
}

const saves = new Map<string, unknown>();
const saveOf = (machine: string) => {
  if (!saves.has(machine)) saves.set(machine, saveBefore(machine, 31, 6, (g) => g.games >= +opt.games).save);
  return saves.get(machine);
};
const median = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
const sites = await Promise.all((positionals.length ? positionals : ['dist']).map(serve));
console.log(`net ${opt.net}, cpu 1/${opt.cpu}, ${opt.runs} runs: median (lowest-highest) in ms`);
try {
  for (const machine of opt.machines.split(','))
    for (const kind of opt.cases.split(',')) {
      const all = sites.map((): Run[] => []);
      for (let i = 0; i < +opt.runs; i++) for (const [k, s] of sites.entries()) all[k].push(await run(kind === 'again' ? s.plain : s.base, machine, kind, i === +opt.runs - 1));
      for (const [k, s] of sites.entries()) {
        const show = (f: keyof Run) => `${median(all[k].map((r) => r[f])).toFixed(0)} (${Math.min(...all[k].map((r) => r[f])).toFixed(0)}-${Math.max(...all[k].map((r) => r[f])).toFixed(0)})`;
        console.log(`${machine} ${kind.padEnd(7)} ${s.dir}: playable ${show('ready')}  first paint ${show('paint')}  longest task ${show('longest')}  ${(median(all[k].map((r) => r.bytes)) / 1024).toFixed(0)} KiB`);
      }
    }
} finally {
  for (const s of sites) s.close();
}
process.exit();
