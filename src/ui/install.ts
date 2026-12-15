/**
 * Adding the site to the home screen or the Dock (docs/specs/ui.md). Plain functions over what the
 * browser reports, so they can be tested without one (test/install.test.ts).
 */
import { Store } from './bridge.ts';
import { safariPlatform } from './safari-fps.ts';

/** the manifest's start_url carries ?app: opened as an app, not from a link or a bookmark */
export const APP_PARAM = 'app';
export const LAST_KEY = 'rs.last';

/** which machine a visit starts with: the URL's, else (as an app) the one played last, else machine #1 */
export function firstMachine(params: URLSearchParams, last: string | null, known: (key: string) => boolean): string {
  const m = params.get('m') ?? '';
  if (known(m)) return m;
  return params.has(APP_PARAM) && last && known(last) ? last : 'm1';
}

/** moves the URL to another machine. Machine #1 has no parameter, except as an app, where none means "the last one" */
export function nameMachine(params: URLSearchParams, key: string) {
  if (key === 'm1' && !params.has(APP_PARAM)) params.delete('m');
  else params.set('m', key);
}

/** how this browser adds the site: by its share menu, the Mac's menu bar, or some menu of its own */
export type InstallWay = 'ios' | 'mac' | 'menu';
export function installWay(ua: string, touches: number): InstallWay {
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && touches > 1)) return 'ios';
  return safariPlatform(ua, touches) === 'mac' ? 'mac' : 'menu';
}

interface InstallPrompt extends Event {
  prompt(): Promise<unknown>;
}
/** Chrome's offer to install, kept for the button in 設定; it can be used once */
export const installPrompt = new Store<InstallPrompt | null>(null);
/** true when running as an app already */
export const asApp = new Store(false);

/** call once, early: Chrome makes its offer soon after loading */
export function watchInstall() {
  const standalone = matchMedia('(display-mode: standalone)');
  const see = () => asApp.set(standalone.matches || (navigator as { standalone?: boolean }).standalone === true);
  see();
  standalone.addEventListener('change', see);
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // no banner over the cabinet
    installPrompt.set(e as InstallPrompt);
  });
  window.addEventListener('appinstalled', () => installPrompt.set(null));
}
