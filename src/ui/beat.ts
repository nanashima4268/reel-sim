/**
 * How late the player's presses arrive: a line crosses a mark once a beat and the player taps along, so the reaction time
 * cancels out and only the device's delay is left. Shared by the settings page (app/Calibrate.tsx) and the loading
 * screen (src/front/timing.ts), so that both come to the same value.
 */
export const PERIOD = 750;
export const BEATS = 20;
/** the first taps only find the rhythm */
export const SKIP = 4;
/** the line stops here, counted from the first beat */
export const LENGTH = PERIOD * (BEATS + 1);

/** ms late (median) and half the spread between the quartiles; 'few' without enough taps */
export type Measured = 'few' | { ms: number; spread: number };

export function judge(taps: readonly number[]): Measured {
  const use = taps.slice(SKIP).sort((a, b) => a - b);
  const q = (k: number) => use[Math.floor(use.length * k)];
  return use.length < 8 ? 'few' : { ms: Math.round(q(0.5)), spread: Math.round((q(0.75) - q(0.25)) / 2) };
}

/** collects the taps on `pad` and the space key around the beats from `t0` to the `last`; returns what ends it */
export function listen(pad: HTMLElement, t0: number, taps: number[], tapped: () => void, last = BEATS): () => void {
  const tap = (ts: number) => {
    const k = Math.round((ts - t0) / PERIOD);
    if (k < 0 || k > last) return;
    taps.push(ts - (t0 + k * PERIOD));
    tapped();
  };
  const touch = (e: TouchEvent) => (tap(e.timeStamp), e.preventDefault());
  const mouse = (e: MouseEvent) => tap(e.timeStamp);
  const key = (e: KeyboardEvent) => {
    // the first notice and other buttons keep their key
    if (e.key !== ' ' || !pad.isConnected || document.getElementById('notice') || (e.target instanceof HTMLButtonElement && e.target !== pad)) return;
    if (!e.repeat) tap(e.timeStamp);
    e.preventDefault();
    e.stopImmediatePropagation();
  };
  pad.addEventListener('touchstart', touch, { passive: false });
  pad.addEventListener('mousedown', mouse);
  window.addEventListener('keydown', key, true);
  return () => {
    pad.removeEventListener('touchstart', touch);
    pad.removeEventListener('mousedown', mouse);
    window.removeEventListener('keydown', key, true);
  };
}
