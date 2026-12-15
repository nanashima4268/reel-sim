/**
 * Keeps the screen on during auto play (docs/specs/ui.md). The browser drops the lock whenever the page
 * is hidden, so it is taken again on return. Without support, or when the device refuses (low battery),
 * nothing happens: auto play never depends on it.
 */
interface Lock {
  readonly released: boolean;
  release(): Promise<unknown>;
}
interface Page extends EventTarget {
  readonly visibilityState: string;
}

export function screenKeeper(page: Page, wakeLock: { request(type: 'screen'): Promise<Lock> } | undefined): (on: boolean) => void {
  let wanted = false;
  let asking = false;
  let lock: Lock | null = null;
  const drop = () => {
    lock?.release().catch(() => {});
    lock = null;
  };
  const take = async () => {
    if (!wakeLock || !wanted || asking || page.visibilityState !== 'visible' || (lock && !lock.released)) return;
    asking = true;
    try {
      lock = await wakeLock.request('screen');
    } catch { /* refused: tried again on the next start or return */ }
    asking = false;
    if (!wanted) drop(); // stopped while asking
  };
  page.addEventListener('visibilitychange', () => void take());
  return (on) => {
    wanted = on;
    if (on) void take();
    else drop();
  };
}
