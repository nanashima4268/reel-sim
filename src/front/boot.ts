/** What the loading screen tells while a machine is put together (index.html, docs/specs/loading.md). */

/** index.html: how far the scripts are with their work, 0 to 1, and what is being done */
declare function loadStep(work: number, text?: string): void;

/** loading rests while something needs smooth frames (timing.ts): drawing and building shaders stop the browser's own animations too */
let resting: Promise<void> | null = null;
/** who may still be at work after `rest` was called, because the driver goes on by itself */
export const busyWith = new Set<() => boolean>();
/** where loading can stop: waits while it rests */
export async function rested() {
  while (resting) await resting;
}
const STEADY_MS = 500;
const LONGEST_REST_MS = 10_000;
/** stops loading at the next `rested`; `quiet` comes when frames have been steady for a while. Loading goes on after `go` */
export function rest(): { quiet: Promise<void>; go: () => void } {
  let go = () => undefined as void;
  const mine = new Promise<void>((r) => (go = r));
  resting = mine;
  void mine.then(() => resting === mine && (resting = null));
  const quiet = (async () => {
    const from = performance.now();
    let last = from;
    let steady = from;
    while (last - steady < STEADY_MS && last - from < LONGEST_REST_MS) {
      await new Promise(requestAnimationFrame);
      const now = performance.now();
      if (now - last > 50 || [...busyWith].some((busy) => busy())) steady = now;
      last = now;
    }
  })();
  return { quiet, go };
}

let paintedAt = 0;
/** lets the page show itself if it has not been able to for a while */
export async function breathe() {
  await rested();
  if (performance.now() - paintedAt < 80) return;
  // a page in the background gets no frames
  await Promise.race([new Promise(requestAnimationFrame), new Promise((r) => setTimeout(r, 60))]);
  await new Promise((r) => setTimeout(r));
  paintedAt = performance.now();
}

/** while the shaders are built: by far the longest step on a device that has not built them before, which is then said */
export const LIGHT_TEXT = '光と質感を準備中';
export const SLOW_MS = 2000;

export const tell = (work: number, text?: string) => loadStep(work, text);
export async function step(work: number, text?: string) {
  tell(work, text);
  await breathe();
}

let stage = { name: 'load:script', at: 0 };
/** where the time of a start goes, for tools/load-time.ts --trace and the browser's own tools: from here on it is `name`'s */
export function timed(name: string) {
  const now = performance.now();
  performance.measure(stage.name, { start: stage.at, end: now });
  stage = { name: `load:${name}`, at: now };
}
