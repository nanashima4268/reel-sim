/**
 * Spreads simulations over the CPU cores. Every job has its own seed, so the numbers are the same
 * as in one thread, whatever the number of workers.
 *   JOBS=4 node tools/validate.ts   (default: all cores but two)
 */
import { availableParallelism } from 'node:os';
import { Worker } from 'node:worker_threads';
import type { Player } from '../src/engine/machine.ts';
import type { RegulationProfile } from '../src/engine/regulation.ts';
import type { MachineSpec } from '../src/engine/types.ts';
import type { PassReport } from '../src/engine/validate.ts';
import type { Jobs } from './parallel-worker.ts';

type Args<K extends keyof Jobs> = Parameters<Jobs[K]> extends [unknown, ...infer A] ? A : never;
interface Task {
  message: { job: string; specId: number; spec: MachineSpec; args: unknown[] };
  resolve: (r: never) => void;
  reject: (e: unknown) => void;
}

const SIZE = Math.max(1, Number(process.env.JOBS) || availableParallelism() - 2);
const queue: Task[] = [];
const idle: Worker[] = [];
let started = 0;
const specIds = new Map<MachineSpec, number>();

function next(w: Worker): void {
  const t = queue.shift();
  if (!t) {
    idle.push(w);
    w.unref(); // an idle pool does not keep the tool running
    return;
  }
  w.ref();
  // take off only these listeners: removeAllListeners() also removes Node's own and the worker goes silent
  const off = () => w.off('message', ok).off('error', fail).off('exit', exit);
  const ok = (r: unknown) => (off(), t.resolve(r as never), next(w));
  const fail = (e: unknown) => {
    off();
    started--;
    t.reject(e);
  };
  const exit = (code: number) => fail(new Error(`worker stopped (exit code ${code})`));
  w.on('message', ok).on('error', fail).on('exit', exit);
  w.postMessage(t.message);
}

/** Run one simulation in a worker: the same arguments as the function itself, with the spec for the compiled machine. */
export function run<K extends keyof Jobs>(job: K, spec: MachineSpec, ...args: Args<K>): Promise<ReturnType<Jobs[K]>> {
  let specId = specIds.get(spec);
  if (specId === undefined) specIds.set(spec, (specId = specIds.size));
  return new Promise((resolve, reject) => {
    queue.push({ message: { job, specId, spec, args }, resolve, reject });
    const w = idle.pop() ?? (started < SIZE ? (started++, new Worker(new URL('./parallel-worker.ts', import.meta.url))) : null);
    if (w) next(w);
  });
}

/** passRate() with its trials shared out: trial t uses seed + t * 7919 there, so a part only starts at a later seed. */
export async function passRateParallel(spec: MachineSpec, reg: RegulationProfile, setting: number, player: Player, trials: number, seed: number): Promise<PassReport> {
  const size = Math.max(10, Math.ceil(trials / SIZE));
  const parts: Promise<PassReport>[] = [];
  for (let t = 0; t < trials; t += size) parts.push(run('passRate', spec, reg, setting, player, Math.min(size, trials - t), seed + t * 7919));
  const total = { sliding: 0, blocks: 0 };
  const failuresSliding: Record<string, number> = {};
  for (const r of await Promise.all(parts)) {
    total.sliding += Math.round(r.passSliding * r.trials);
    total.blocks += Math.round(r.passBlocks * r.trials);
    for (const [k, n] of Object.entries(r.failuresSliding)) failuresSliding[k] = (failuresSliding[k] ?? 0) + n;
  }
  return { setting: setting + 1, player, trials, passSliding: total.sliding / trials, passBlocks: total.blocks / trials, failuresSliding };
}
