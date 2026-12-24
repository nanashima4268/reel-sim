/** Does the jobs of craft-jobs.ts off the main thread. */
import { jobs } from './craft-jobs.ts';

const scope = self as unknown as {
  onmessage: ((e: MessageEvent<{ id: number; kind: keyof typeof jobs; given: unknown }>) => void) | null;
  postMessage(m: unknown, transfer: Transferable[]): void;
};
scope.onmessage = ({ data: { id, kind, given } }) => {
  const made = (jobs[kind] as (given: unknown) => ArrayBufferView | Record<string, ArrayBufferView>)(given);
  const views = ArrayBuffer.isView(made) ? [made] : Object.values(made);
  scope.postMessage({ id, made }, views.map((v) => v.buffer as ArrayBuffer));
};
