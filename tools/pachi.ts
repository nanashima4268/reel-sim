/**
 * Fires balls at the board of pachinko machine #1 and counts what becomes of them.
 *   node tools/pachi.ts scan            where balls go for each launch speed
 *   node tools/pachi.ts check [speed]   overlap, leaks, resting balls, half step, speed of the sum
 *   node tools/pachi.ts vary [speed]    starts and returned balls when one nail setting moves
 *   node tools/pachi.ts trace [speed]   out/pachi/trace.json: the board and the paths of 40 balls
 *   node tools/pachi.ts motion [speed]  how balls dance: speeds, turns and stays, as measured in film (docs/research/pachinko-board.md)
 * SHOTS=6000  DOORS=big,den  SET='{"heso":13}'  JITTER=0.006 (assumed)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { type Ball, STEP, World } from '../src/engine/pachi/physics.ts';
import { Rng } from '../src/engine/rng.ts';
import { P1 } from '../src/machines/p1.ts';
import { NAILS, type Nails, p1Board } from '../src/machines/p1-board.ts';

/** a shot leaves every 0.6 s */
const EVERY = 0.6;
export interface Job {
  speed: number;
  shots: number;
  seed: number;
  jitter: number;
  set: Partial<Nails>;
  doors: string[];
  h?: number;
}
export interface Result {
  shots: number;
  count: Record<string, number>;
  /** balls on the board longer than 20 s, and balls outside it */
  stuck: { x: number; y: number }[];
  lost: { x: number; y: number }[];
  overlap: Record<string, number>;
  /** touches of nails per ball, mean life of a ball (s) */
  touches: number;
  life: number;
  ms: number;
}

/** launch speeds: the wanted one with a bell-shaped error, from four even numbers */
const strike = (rng: Rng, speed: number, jitter: number) => {
  let s = -2;
  for (let i = 0; i < 4; i++) s += rng.next() / 4294967296;
  return speed * (1 + s * 1.732 * jitter);
};

export function fire(job: Job, watch?: (w: World, shot: Ball[]) => void): Result {
  const h = job.h ?? STEP;
  const w = new World(p1Board({ ...NAILS, ...job.set }), undefined, h);
  for (const d of job.doors) w.open.add(d);
  const rng = new Rng(job.seed);
  const r: Result = { shots: job.shots, count: {}, stuck: [], lost: [], overlap: {}, touches: 0, life: 0, ms: 0 };
  w.listener = {
    touch: (_, what) => what === 'nail' && r.touches++,
    overlap: (_, what, d) => d > (r.overlap[what] ?? 0) && (r.overlap[what] = d),
  };
  const every = Math.round(EVERY / h);
  const t0 = performance.now();
  for (let i = 0, fired = 0; fired < job.shots || w.balls.length; i++) {
    if (i % every === 0 && fired < job.shots) {
      w.launch(strike(rng, job.speed, job.jitter));
      fired++;
    }
    for (const o of w.step()) {
      r.count[o.id] = (r.count[o.id] ?? 0) + 1;
      r.life += o.ball.age;
    }
    if (i % 200 === 0)
      w.balls = w.balls.filter((b) => {
        const out = Math.abs(b.x) > 215 || b.y > 229 || b.y < -232;
        if (out) r.lost.push({ x: b.x, y: b.y });
        else if (b.age > 20) r.stuck.push({ x: b.x, y: b.y });
        return !out && b.age <= 20;
      });
    watch?.(w, w.balls);
  }
  r.touches /= job.shots;
  r.life /= job.shots;
  r.ms = performance.now() - t0;
  return r;
}

const SIZE = Math.max(1, Number(process.env.JOBS) || Math.min(12, availableParallelism() - 4));
/** run the jobs on all cores, each split into parts of at most 500 shots, and add the parts up */
export async function fireAll(jobs: Job[]): Promise<Result[]> {
  const parts = jobs.flatMap((j, k) => Array.from({ length: Math.ceil(j.shots / 500) }, (_, i) => ({ k, job: { ...j, shots: Math.min(500, j.shots - i * 500), seed: j.seed + i * 7919 } })));
  const got: { k: number; r: Result }[] = [];
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(SIZE, parts.length) }, () => {
      const w = new Worker(new URL(import.meta.url), { workerData: 'pachi' });
      return new Promise<void>((done, fail) => {
        const go = () => (next < parts.length ? w.postMessage(parts[next++]) : (w.terminate(), done()));
        w.on('message', (m) => (got.push(m), go())).on('error', fail);
        go();
      });
    }),
  );
  return jobs.map((j, k) => {
    const sum: Result = { shots: j.shots, count: {}, stuck: [], lost: [], overlap: {}, touches: 0, life: 0, ms: 0 };
    for (const { r } of got.filter((g) => g.k === k)) {
      for (const [id, n] of Object.entries(r.count)) sum.count[id] = (sum.count[id] ?? 0) + n;
      for (const [id, d] of Object.entries(r.overlap)) sum.overlap[id] = Math.max(sum.overlap[id] ?? 0, d);
      sum.stuck.push(...r.stuck);
      sum.lost.push(...r.lost);
      sum.touches += (r.touches * r.shots) / j.shots;
      sum.life += (r.life * r.shots) / j.shots;
      sum.ms += r.ms;
    }
    return sum;
  });
}

const IDS = ['heso', 'side', 'gate', 'den', 'big', 'v', 'out', 'foul'];
const line = (r: Result) => IDS.map((id) => `${id} ${(((r.count[id] ?? 0) / r.shots) * 100).toFixed(1)}`).join('  ') + `  stuck ${r.stuck.length} lost ${r.lost.length}  nails ${r.touches.toFixed(0)} life ${r.life.toFixed(1)}s`;

if (!isMainThread && workerData === 'pachi') parentPort!.on('message', ({ k, job }) => parentPort!.postMessage({ k, r: fire(job) }));
else if (import.meta.main) {
  const [what = 'scan', arg] = process.argv.slice(2);
  const base = { shots: Number(process.env.SHOTS) || 2000, seed: 1, jitter: Number(process.env.JITTER) || 0.006, set: JSON.parse(process.env.SET ?? '{}'), doors: process.env.DOORS?.split(',') ?? [] };
  const speed = Number(arg) || 3000;
  if (what === 'scan') {
    const jobs = Array.from({ length: 20 }, (_, i) => ({ ...base, speed: 2700 + i * 30 }));
    (await fireAll(jobs)).forEach((r, i) => console.log(jobs[i].speed, line(r)));
  } else if (what === 'check') {
    const [a, b] = await fireAll([{ ...base, speed }, { ...base, speed, h: STEP / 2 }]);
    for (const [name, r] of [['step', a], ['half', b]] as const) {
      console.log(name, line(r));
      console.log('  deepest overlap (mm)', Object.entries(r.overlap).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '), ` ${((r.ms / r.shots) * 1000).toFixed(0)} us a shot`);
      for (const [k, l] of [['stuck', r.stuck], ['lost', r.lost]] as const) if (l.length) console.log(`  ${k} at`, l.slice(0, 12).map((p) => `${p.x.toFixed(0)},${p.y.toFixed(0)}`).join(' '));
    }
  } else if (what === 'vary') {
    const now = { ...NAILS, ...base.set };
    const steps: [keyof Nails, number[]][] = [['heso', [-1, -0.5, 0.5, 1]], ['yori', [-0.5, 0.5]], ['yoriX', [-1, -0.5, 0.5, 1]], ['warp', [-2, 2]], ['spill', [-2, 2]], ['side', [0.5, 1]], ['sideR', [-1, 1]], ['feed', [-1.5, 1.5]], ['rightX', [-4, 4]]];
    const jobs = [{ ...base, speed, set: now }, ...steps.flatMap(([k, ds]) => ds.map((d) => ({ ...base, speed, set: { ...now, [k]: now[k] + d } })))];
    const names = ['as set', ...steps.flatMap(([k, ds]) => ds.map((d) => `${k} ${d > 0 ? '+' : ''}${d}`))];
    (await fireAll(jobs)).forEach((r, i) => {
      const [start, side] = [(r.count.heso ?? 0) / r.shots, (r.count.side ?? 0) / r.shots];
      const back = start * P1.prize.heso + side * P1.prize.side;
      console.log(names[i].padEnd(10), `start ${(start * 100).toFixed(2)} +-${(Math.sqrt(start / r.shots) * 100).toFixed(2)}  side ${(side * 100).toFixed(1)}  returned ${(back * 100).toFixed(1)}%  spins/250 balls ${((start / (1 - back)) * 250).toFixed(1)}  stuck ${r.stuck.length} lost ${r.lost.length}`);
    });
  } else if (what === 'motion') {
    // pictures at 60 a second, as in the film; the places are the same distances from the start mouth's left nail
    const places = { 'last nails': [-49, -7, -111, -83], road: [-155, -30, -105, -20], 'left strip': [-199, -118, 60, 137] } as const;
    const old = new Map<number, number[]>();
    const seen = Object.fromEntries(Object.keys(places).map((k) => [k, { v: [] as number[], x: [] as number[], stay: new Map<number, number>(), turns: 0 }]));
    let i = 0;
    const r = fire({ ...base, shots: Math.min(base.shots, 600), speed }, (_, balls) => {
      if (i++ % 100 && i % 100 !== 34 && i % 100 !== 68) return;
      for (const b of balls) {
        const p = old.get(b.id);
        for (const [k, [x0, x1, y0, y1]] of Object.entries(places)) {
          if (!p || !b.entered || b.x < x0 || b.x > x1 || b.y < y0 || b.y > y1 || p[0] < x0 || p[0] > x1 || p[1] < y0 || p[1] > y1) continue;
          const s = seen[k];
          s.v.push(Math.hypot(b.x - p[0], b.y - p[1]) * 0.06);
          s.x.push((b.x - p[0]) * 0.06);
          s.stay.set(b.id, (s.stay.get(b.id) ?? 0) + 1 / 60);
          if (p[2] < -0.5 && b.y - p[1] > 0.5) s.turns++;
        }
        old.set(b.id, [b.x, b.y, p ? b.y - p[1] : 0]);
      }
    });
    const spread = (v: number[]) => (v.sort((a, b) => a - b), [0.1, 0.25, 0.5, 0.75, 0.9].map((p) => (v[Math.floor(v.length * p)] ?? 0).toFixed(2)).join(' '));
    console.log(line(r), '\nplace       speed m/s 10/25/50/75/90%    going back  stay s, 10-90%             bounces a second');
    for (const [k, s] of Object.entries(seen)) console.log(k.padEnd(11), spread(s.v).padEnd(29), (s.x.filter((v) => v < -0.03).length / s.x.length).toFixed(2).padEnd(11), spread([...s.stay.values()]).padEnd(28), (s.turns / (s.v.length / 60)).toFixed(1));
  } else if (what === 'trace') {
    const paths = new Map<number, number[]>();
    let i = 0;
    const r = fire({ ...base, shots: 40, speed }, (_, balls) => {
      if (i++ % 16 === 0) for (const b of balls) (paths.get(b.id) ?? paths.set(b.id, []).get(b.id)!).push(Math.round(b.x * 10) / 10, Math.round(b.y * 10) / 10);
    });
    mkdirSync('out/pachi', { recursive: true });
    writeFileSync('out/pachi/trace.json', JSON.stringify({ board: p1Board({ ...NAILS, ...base.set }), paths: [...paths.values()] }));
    console.log(line(r));
  }
}
