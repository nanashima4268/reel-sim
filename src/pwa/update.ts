/**
 * The page's side of the service worker (docs/specs/offline.md). A new version waits until play allows
 * it: the button in the notice, a move to another machine, or the next time the site opens.
 */
import { Store } from '../ui/bridge.ts';
import type { ToWorker } from './messages.ts';

declare const __SERVICE_WORKER__: boolean;
const HOUR = 3_600_000;
const supported = import.meta.env.PROD && __SERVICE_WORKER__ && 'serviceWorker' in navigator;

export interface UpdateView {
  /** a new version is waiting */
  ready: boolean;
  /** it would end the session of the machine being played */
  ends: boolean;
  /** the player asked for it; it follows the game being played */
  asked: boolean;
}
export const update = new Store<UpdateView>({ ready: false, ends: false, asked: false });
/** null: this browser (or the development server) cannot; false: being prepared */
export const offline = new Store<boolean | null>(supported ? false : null);

let reg: ServiceWorkerRegistration | undefined;
const tell = (w: ServiceWorker, m: ToWorker, ports: Transferable[] = []) => w.postMessage(m, ports);
const within = <T>(p: Promise<T>, ms: number, otherwise: T) => Promise.race([p, new Promise<T>((r) => setTimeout(r, ms, otherwise))]);
const takenOver = () => new Promise<boolean>((r) => navigator.serviceWorker.addEventListener('controllerchange', () => r(true), { once: true }));

/**
 * Before anything is built: a version that was already waiting takes over now. Resolves to true when
 * the page is about to load again. Another window that plays keeps it waiting. `told` is called when there is one to wait for.
 */
export async function switchAtStart(told: () => void): Promise<boolean> {
  if (!supported || !navigator.serviceWorker.controller) return false;
  try {
    const waiting = (await within(navigator.serviceWorker.getRegistration(), 1000, undefined))?.waiting;
    if (!waiting) return false;
    told();
    // Chrome lets a version take over only when the old one has nothing left to answer, and it is still
    // answering for this page's own files. Asked during the load, or right after it, every other switch
    // stalled for some 20 s; after a short rest none did (docs/research/pwa.md)
    if (document.readyState !== 'complete') await within(new Promise((r) => addEventListener('load', () => r(null), { once: true })), 5000, null);
    await new Promise((r) => setTimeout(r, 600));
    const over = takenOver();
    const { port1, port2 } = new MessageChannel();
    const alone = new Promise<boolean>((r) => (port1.onmessage = (e) => r(e.data)));
    tell(waiting, { type: 'switch-if-alone' }, [port2]);
    if (!(await within(alone, 1500, false)) || !(await within(over, 3000, false))) return false;
    location.reload();
    return true;
  } catch {
    return false;
  }
}

/** loads `url` (or this page again), in the new version if one waits */
export async function moveTo(url = location.href) {
  const waiting = reg?.waiting;
  if (waiting) {
    const over = takenOver();
    tell(waiting, { type: 'switch' });
    await within(over, 3000, false);
  }
  if (url === location.href) location.reload();
  else location.href = url;
}

/** registers the worker once play is possible, and looks for new versions. `version` is this machine's */
export async function watchUpdates(machine: string, version: string, asApp: boolean) {
  // asks to be left alone when the disk fills up. Chrome and Safari decide silently; Firefox would ask the player
  if (!/Firefox/.test(navigator.userAgent)) void navigator.storage?.persist?.().catch(() => undefined);
  if (!supported) return;
  const sw = navigator.serviceWorker;
  try {
    const r = (reg = await sw.register('./sw.js', { updateViaCache: 'none' }));
    const ready = async () => {
      // not kept by the worker: this is the new version's own list
      const next = await fetch('./versions.json', { cache: 'no-store' }).then((x) => x.json()).catch(() => null);
      update.update({ ready: true, ends: next !== null && next[machine] !== version });
    };
    if (r.waiting && sw.controller) void ready();
    r.addEventListener('updatefound', () => {
      const w = r.installing;
      w?.addEventListener('statechange', () => {
        if (w.state === 'installed' && sw.controller && r.waiting) void ready();
      });
    });
    let last = Date.now();
    const look = () => {
      if (document.hidden || Date.now() - last < 60_000) return;
      last = Date.now();
      r.update().catch(() => undefined); // no network: later
    };
    document.addEventListener('visibilitychange', look);
    setInterval(look, HOUR);
    await sw.ready;
    offline.set(true);
    if (asApp) tell((await sw.ready).active!, { type: 'keep-large' });
  } catch {
    offline.set(null); // storage is blocked, or the files could not be fetched: the site works as before
  }
}
