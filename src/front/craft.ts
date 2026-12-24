/** Hands the jobs of craft-jobs.ts to a worker while the page goes on; without one they are done here, one at a time. */
import { jobs } from './craft-jobs.ts';

type Jobs = typeof jobs;
type Given<K extends keyof Jobs> = Parameters<Jobs[K]> extends [infer A] ? A : null;
interface Order {
  id: number;
  kind: keyof Jobs;
  given: unknown;
  done: (made: never) => void;
  over: () => void;
}
const orders = new Map<number, Order>();
let waiting: Promise<void>[] = [];
let count = 0;
let worker: Worker | null | undefined;

const deliver = (id: number, made: unknown) => {
  const o = orders.get(id);
  orders.delete(id);
  o?.done(made as never);
  o?.over();
};
/** the worker does not start, or has died: what it still owes is done here */
function alone() {
  worker?.terminate();
  worker = null;
  for (const o of [...orders.values()]) deliver(o.id, (jobs[o.kind] as (given: unknown) => unknown)(o.given));
}
function start() {
  try {
    const w = new Worker(new URL('./craft-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = ({ data }: MessageEvent<{ id: number; made: unknown }>) => deliver(data.id, data.made);
    w.onerror = alone;
    return w;
  } catch {
    return null;
  }
}

/** `done` gets the result later, always before `crafted` resolves */
export function craft<K extends keyof Jobs>(kind: K, given: Given<K>, done: (made: ReturnType<Jobs[K]>) => void) {
  const id = count++;
  waiting.push(new Promise((over) => orders.set(id, { id, kind, given, done, over })));
  if (worker === undefined) worker = start();
  if (worker) worker.postMessage({ id, kind, given });
  else alone();
}

/** waits for all that was ordered; the worker is let go */
export async function crafted() {
  while (waiting.length) {
    const now = waiting;
    waiting = [];
    await Promise.all(now);
  }
  worker?.terminate();
  worker = undefined;
}
