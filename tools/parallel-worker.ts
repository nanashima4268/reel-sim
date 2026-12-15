/** Worker side of tools/parallel.ts: runs one job at a time and keeps its compiled machines. */
import { parentPort } from 'node:worker_threads';
import { atStats } from '../src/engine/at.ts';
import { CompiledMachine } from '../src/engine/machine.ts';
import { machineRateCompiled, passRate } from '../src/engine/validate.ts';
import { atMachine, fastAt, normalMachine } from './gameplay.ts';

/** jobs a worker can do; each takes the compiled machine first */
const JOBS = { passRate, machineRateCompiled, atStats, normalMachine, atMachine, fastAt };
export type Jobs = typeof JOBS;

const machines = new Map<number, CompiledMachine>();
parentPort!.on('message', ({ job, specId, spec, args }) => {
  let cm = machines.get(specId);
  if (!cm) {
    // control tables take tens of MB per machine: keep the last few only
    if (machines.size >= 2) machines.delete(machines.keys().next().value!);
    machines.set(specId, (cm = new CompiledMachine(spec)));
  }
  const run = JOBS[job as keyof Jobs] as (...a: unknown[]) => unknown;
  parentPort!.postMessage(run(cm, ...args));
});
