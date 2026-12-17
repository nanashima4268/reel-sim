/** Worker side of tools/parallel.ts: runs one job at a time and keeps its compiled machines. */
import { parentPort } from 'node:worker_threads';
import { artStats } from '../src/engine/art.ts';
import { atStats } from '../src/engine/at.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { machineRateCompiled, passRate } from '../src/engine/validate.ts';
import { atMachine, fastAt, normalMachine } from './gameplay.ts';

/** jobs a worker can do by name; each takes the compiled machine first. Other functions: task() in parallel.ts */
const JOBS = { passRate, machineRateCompiled, atStats, artStats, normalMachine, atMachine, fastAt };
export type Jobs = typeof JOBS;

type Fn = (...a: unknown[]) => unknown;
const machines = new Map<number, CompiledMachine>();
parentPort!.on('message', async ({ job, url, specId, spec, args }) => {
  let cm = machines.get(specId);
  if (!cm) {
    // control tables take tens of MB per machine: keep the last few only
    if (machines.size >= 2) machines.delete(machines.keys().next().value!);
    machines.set(specId, (cm = new CompiledMachine(spec)));
  }
  // a module's own export: the module must run its script only under `if (import.meta.main)`
  const run = (url ? (await import(url))[job] : JOBS[job as keyof Jobs]) as Fn;
  if (typeof run !== 'function') throw new Error(`no job ${job}${url ? ` in ${url}` : ''}`);
  parentPort!.postMessage(run(cm, ...args));
});
