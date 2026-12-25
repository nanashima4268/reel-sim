/**
 * The page's entry: the machine of this visit decides which page is built, the slot machines' (slot.ts) or the
 * pachinko machines' (pachi/page.ts). Both are named in index.html ahead (src/pwa/loading.ts), so this step costs no
 * round trip.
 */
import { PACHI, SLOTS } from '../machines/names.ts';
import { firstMachine, LAST_KEY } from '../ui/install.ts';
import { offerTiming } from './timing.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const known = (k: string) => (SLOTS as readonly string[]).includes(k) || (PACHI as readonly string[]).includes(k);
const last = () => {
  try {
    return localStorage.getItem(LAST_KEY);
  } catch {
    return null; // storage is blocked
  }
};
const machine = firstMachine(new URLSearchParams(location.search), last(), known);

const notice = document.getElementById('notice'); // index.html has removed it if it was read before
const stops = (SLOTS as readonly string[]).includes(machine); // pachinko has nothing to stop in time
if (stops) offerTiming(!!notice);
$('notice-ok')?.addEventListener('click', () => {
  try {
    localStorage.setItem('rs.notice', '1');
  } catch {
    /* storage is blocked: it shows again next time */
  }
  notice?.remove();
});
// Cookie-free Cloudflare Web Analytics, only when a token is given at build time (VITE_CF_BEACON_TOKEN)
{
  const token = import.meta.env.VITE_CF_BEACON_TOKEN as string | undefined;
  if (token) {
    const sc = document.createElement('script');
    sc.defer = true;
    sc.src = 'https://static.cloudflareinsights.com/beacon.min.js';
    sc.dataset.cfBeacon = JSON.stringify({ token });
    document.head.appendChild(sc);
  }
}
/** index.html: reloads once if asked to, otherwise says that loading failed */
declare function bootFailed(retry: boolean): void;
let missingFile = false;
window.addEventListener('vite:preloadError', () => (missingFile = true));
const page = (PACHI as readonly string[]).includes(machine) ? import('./pachi/page.ts').then((p) => p.main(machine)) : import('./slot.ts').then((p) => p.main());
page.then(
  () => {
    try {
      if (!$('loading')) sessionStorage.removeItem('rs.reloaded');
    } catch {
      /* ignore */
    }
  },
  (e) => {
    console.error(e);
    bootFailed(missingFile);
  },
);
