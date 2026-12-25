/** What the loading screen tells while a machine is put together (index.html, docs/specs/loading.md). */

/** index.html: how far the scripts are with their work, 0 to 1, and what is being done */
declare function loadStep(work: number, text?: string): void;

let paintedAt = 0;
/** lets the page show itself if it has not been able to for a while */
export async function breathe() {
  if (performance.now() - paintedAt < 80) return;
  // a page in the background gets no frames
  await Promise.race([new Promise(requestAnimationFrame), new Promise((r) => setTimeout(r, 60))]);
  await new Promise((r) => setTimeout(r));
  paintedAt = performance.now();
}

/** while the shaders are built: by far the longest step on a device that has not built them before, which is then said */
export const LIGHT_TEXT = '光と質感の表示を準備しています';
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
