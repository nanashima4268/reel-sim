/**
 * Path-traces machine p1 on GitHub's computers instead of this one (.github/workflows/render.yml).
 *   node tools/blender/cloud.ts <out.png> [options of render.sh] [--tiles 6]     a picture, taken in tiles side by side
 *   node tools/blender/cloud.ts bake [options of bake.sh]                        the photographs for the game, a camera per computer
 * What lies in tools/blender is sent as it is now, committed or not: it becomes public. render.sh and bake.sh call this for large work.
 * At most 12 computers at a time for everyone on this machine (/tmp/aurora-cloud-*). The log of each: --log.
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..'), PLACES = 12, PAD = 24;
const BLENDER = process.env.BLENDER ?? '/Applications/Blender 4.5.app/Contents/MacOS/Blender';
type Job = { name: string; script: string; args: string[] };

const given = process.argv.slice(2);
const wait = (seconds: number) => new Promise((done) => setTimeout(done, seconds * 1000));
const run = (command: string, args: string[], options: { env?: NodeJS.ProcessEnv; input?: string } = {}) =>
  execFileSync(command, args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'pipe'], ...options }).trim();
/** takes an option out of the arguments */
const take = (name: string, fallback = '') => {
  const i = given.indexOf(name), j = given.findIndex((a) => a.startsWith(name + '='));
  if (i >= 0) return given.splice(i, 2)[1];
  return j >= 0 ? given.splice(j, 1)[0].slice(name.length + 1) : fallback;
};
const flag = (name: string) => given.includes(name) && !!given.splice(given.indexOf(name), 1);

/** a commit of the scene alone, made beside the index and the branch */
function snapshot(jobs: Job[]) {
  if (!existsSync(join(ROOT, 'out/blend/data.json'))) run('node', ['tools/blender/data.ts']);
  const dir = mkdtempSync(join(tmpdir(), 'aurora-')), env = { ...process.env, GIT_INDEX_FILE: join(dir, 'index') };
  try {
    const git = (...args: string[]) => run('git', args, { env });
    git('add', '--', 'tools/blender', 'design/aurora', 'src/front/pachi/lcd/places.json', '.github/workflows/render.yml');
    git('add', '-f', '--', 'out/blend/data.json', ...['out/blend/lcd.png'].filter((f) => existsSync(join(ROOT, f))));
    const list = run('git', ['hash-object', '-w', '--stdin'], { input: JSON.stringify({ jobs }) });
    git('update-index', '--add', '--cacheinfo', `100644,${list},render-request.json`);
    const tree = git('write-tree');
    const private_ = spawnSync('git', ['grep', '-nIE', '/Users/[a-z0-9]+/|/private/tmp/|[A-Za-z0-9._-]+@[a-z0-9-]+\\.(com|jp|net)', tree, '--', '.', ':!tools/blender/cloud.ts'], { cwd: ROOT, encoding: 'utf8' }).stdout;
    if (private_) throw new Error(`not sent, private paths or addresses in:\n${private_.slice(0, 1500)}`);
    // what the server has already is not sent again
    let parent = 'origin/main'; try { parent = run('git', ['rev-parse', '--verify', '-q', '@{upstream}']); } catch { /* a branch of this computer */ }
    return git('commit-tree', tree, '-p', parent, '-m', '描画の依頼（自動）', '-m', 'Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>');
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

const places: string[] = [];
async function reserve(n: number) {
  let told = false;
  while (places.length < n) {
    for (let i = 1; i <= PLACES && places.length < n; i++) {
      const d = `/tmp/aurora-cloud-${i}`;
      try { mkdirSync(d); writeFileSync(d + '/pid', String(process.pid)); places.push(d); } catch {
        const pid = existsSync(d + '/pid') ? Number(readFileSync(d + '/pid', 'utf8')) : 0;
        if (pid) try { process.kill(pid, 0); } catch { rmSync(d, { recursive: true, force: true }); }
      }
    }
    if (places.length >= n) return;
    // whoever gets a part only gives it back, or two would wait for each other
    leave(); if (!told) console.log('AURORA cloud: others are using it, waiting'); told = true; await wait(10 + Math.random() * 10);
  }
}
const leave = () => { for (const d of places.splice(0)) rmSync(d, { recursive: true, force: true }); };
process.on('exit', leave); for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => process.exit(1));

/** waits until nobody else on this computer is sending */
async function turn() {
  const d = '/tmp/aurora-cloud-sending';
  for (;;) {
    try { mkdirSync(d); writeFileSync(d + '/pid', String(process.pid)); break; } catch {
      const pid = existsSync(d + '/pid') ? Number(readFileSync(d + '/pid', 'utf8')) : 0;
      if (pid) try { process.kill(pid, 0); } catch { rmSync(d, { recursive: true, force: true }); continue; }
      await wait(2 + Math.random() * 2);
    }
  }
  places.push(d);
  return () => { rmSync(d, { recursive: true, force: true }); places.splice(places.indexOf(d), 1); };
}

/** has the jobs done and returns the folder with what each made */
async function order(jobs: Job[]) {
  await reserve(Math.min(PLACES, jobs.length));
  const t = Date.now(), gone = () => `${Math.round((Date.now() - t) / 1000)}s`, gh = (...args: string[]) => run('gh', args);
  let id = '';
  // two pushes of the tag at once, or right after each other, can leave one of them without a run: one at a time, and again if need be
  for (let tries = 0; tries < 4 && !id; tries++) {
    const mine = await turn();
    try {
      const sha = snapshot(jobs);
      try { run('git', ['push', '-q', '-f', 'origin', `${sha}:refs/tags/render`]); } catch (e) { console.log('AURORA cloud:', String(e).slice(0, 200)); await wait(5); continue; }
      console.log(`AURORA cloud: ${jobs.length} jobs sent (${gone()})`);
      for (let i = 0; i < 15 && !id; i++) { await wait(4); try { id = gh('api', `repos/{owner}/{repo}/actions/runs?head_sha=${sha}`, '-q', '.workflow_runs[0].id // ""'); } catch { /* the net */ } }
      if (!id) console.log('AURORA cloud: GitHub did not start it, sending it again');
    } finally { mine(); }
  }
  if (!id) throw new Error('GitHub did not start the run');
  for (let last = ''; ;) {
    await wait(12);
    let state = ''; try { state = gh('api', `repos/{owner}/{repo}/actions/runs/${id}`, '-q', '.status + " " + (.conclusion // "")'); } catch { continue; }
    if (state !== last) console.log(`AURORA cloud: ${state} (${gone()})`); last = state;
    if (state.startsWith('completed')) break;
  }
  const dir = mkdtempSync(join(tmpdir(), 'aurora-'));
  try { gh('run', 'download', id, '-D', dir); } catch (e) { console.log('AURORA cloud:', String(e).slice(0, 300)); }
  const made = existsSync(dir) ? readdirSync(dir) : [], missing = jobs.filter((j) => !made.includes(j.name));
  // what they said; of those that failed the first is enough
  if (log || missing.length) for (const l of gh('run', 'view', id, '--log').split('\n')) {
    const [name, , ...text] = l.split('\t'), said = text.join(' ').replace(/^\S+ /, '');
    if ((log && !missing.some((j) => j.name === name) || name === missing[0]?.name) && /^(AURORA|.*Error|Traceback|  File|Model name)/.test(said) && !/Not freed memory|note:/.test(said)) console.log(`  ${name}  ${said.slice(0, 240)}`);
  }
  leave();
  if (missing.length) { console.log('AURORA cloud: failed:', missing.map((j) => j.name).join(' ')); process.exitCode = 1; }
  // one job alone is unpacked without a folder of its own by older versions of gh
  return { dir, at: (name: string) => existsSync(join(dir, name)) ? join(dir, name) : dir, made: jobs.filter((j) => !missing.includes(j)), gone };
}

const log = flag('--log');
if (given[0] === 'bake') {
  given.shift();
  const out = take('--out', 'out/bake/p1'), quality = take('--quality', 'draft'), stages = take('--stages', 'shape,shots,rooms').split(','), shots = take('--shots'), fresh = flag('--fresh');
  const source = readFileSync(join(ROOT, 'tools/blender/bake.py'), 'utf8');
  const all = [...source.match(/^CAMS = \{([\s\S]*?)^\}/m)![1].matchAll(/'(\w+)': \(/g)].map((m) => m[1]);
  const usual = source.match(new RegExp(`'${quality}': dict\\(.*cams='([^']*)'`))![1];
  const cams = (take('--cams') || usual || all.join(',')).split(',');
  const to = resolve(ROOT, out); if (fresh) rmSync(to, { recursive: true, force: true }); mkdirSync(to, { recursive: true });
  const job = (name: string, ...args: string[]): Job => ({ name, script: 'bake.py', args: ['--out', 'out/cloud', '--quality', quality, ...given, ...args] });
  const jobs: Job[] = [];
  if (stages.includes('shape')) jobs.push(job('shape', '--stages', 'shape', '--cams', cams.join(',')));
  if (stages.includes('rooms')) jobs.push(job('rooms', '--stages', 'rooms', '--cams', cams[0]));
  if (stages.includes('shots')) for (const c of cams) {
    // the sharp camera's three large pictures each have a computer to themselves, or several: they are taken in bands
    const large = ['base', 'front', 'hall'], bands = quality === 'final' ? { base: 5, front: 1, hall: 2 } as Record<string, number> : {};
    if (c === 'front' && !shots) { for (const l of large) for (let i = 0, n = bands[l] ?? 1; i < n; i++) jobs.push(job(`${c}-${l}${n > 1 ? i : ''}`, '--stages', 'shots', '--cams', c, '--shots', l, ...(n > 1 ? ['--tile', `${i}/${n}`] : []))); jobs.push(job(`${c}-rest`, '--stages', 'shots', '--cams', c, '--skip', large.join(','))); }
    else jobs.push(job(c, '--stages', 'shots', '--cams', c, ...(shots ? ['--shots', shots] : [])));
  }
  const { dir, at, made, gone } = await order(jobs);
  const index = join(to, 'shots.json'), book = existsSync(index) ? JSON.parse(readFileSync(index, 'utf8')) : {};
  for (const j of made) {
    const from = at(j.name), part = join(from, 'shots.json');
    if (existsSync(part)) { Object.assign(book, JSON.parse(readFileSync(part, 'utf8'))); rmSync(part); }
    cpSync(from, to, { recursive: true });
  }
  writeFileSync(index, JSON.stringify(book)); rmSync(dir, { recursive: true, force: true });
  console.log(`AURORA ${out}: ${made.length} of ${jobs.length} jobs in ${gone()}`);
} else {
  const out = resolve(ROOT, given.shift()!), [w, h] = take('--size', '750x1000').split('x').map(Number), samples = Number(take('--samples', '32')), crop = take('--crop'), save = take('--save');
  if (save) throw new Error('--save works on this computer only');
  take('--threads');
  // the part that is wanted, in pixels, cut into tiles that overlap by PAD
  const [x0, y0, x1, y1] = crop ? crop.split(',').map((v, i) => Math.round(Number(v) * (i % 2 ? h : w))) : [0, 0, w, h], W = x1 - x0, H = y1 - y0;
  const n = Number(take('--tiles')) || Math.max(1, Math.min(PLACES, Math.ceil(W * H * samples / 12e6)));
  const cols = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * W / H)))), rows = Math.max(1, Math.floor(n / cols));
  const tiles = Array.from({ length: cols * rows }, (_, i) => {
    const c = i % cols, r = Math.floor(i / cols);
    return [Math.max(x0, x0 + Math.round(W * c / cols) - PAD), Math.max(y0, y0 + Math.round(H * r / rows) - PAD), Math.min(x1, x0 + Math.round(W * (c + 1) / cols) + PAD), Math.min(y1, y0 + Math.round(H * (r + 1) / rows) + PAD)];
  });
  // a quarter of a pixel keeps Blender from rounding down to the one before
  const jobs = tiles.map(([a, b, c, d], i): Job => ({ name: `tile-${i}`, script: 'aurora.py', args: ['out/cloud/tile.png', ...given, '--size', `${w}x${h}`, '--samples', String(samples), '--crop', [(a + 0.25) / w, (b - 0.25) / h, (c + 0.25) / w, (d - 0.25) / h].map((v) => v.toFixed(7)).join(',')] }));
  const { dir, at, made, gone } = await order(jobs);
  if (made.length === jobs.length) {
    mkdirSync(dirname(out), { recursive: true });
    const python = join(dirname(BLENDER), '../Resources/4.5/python/bin/python3.11');
    console.log(run(python, ['tools/blender/cloud_join.py', out, `${W}x${H}`, String(PAD), ...tiles.map(([a, b], i) => `${a - x0},${b - y0},${join(at(`tile-${i}`), 'tile.png')}`)]));
    console.log(`AURORA ${out.replace(ROOT + '/', '')} ${W}x${H} ${samples} samples, ${jobs.length} computers, ${gone()}`);
  }
  rmSync(dir, { recursive: true, force: true });
}
