import { useSyncExternalStore } from 'react';
import type { Store } from '../bridge.ts';

export function useStore<T>(s: Store<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** narrow and tall (a phone held upright, a small window); the same query as the `phone:` variant in theme.css */
export const PHONE = '(max-width: 839px) and (min-height: 521px)';

/** too low for bars (a phone held sideways); the `short:` variant in theme.css */
export const SHORT = '(max-height: 520px)';

/** true while the media query matches */
export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (fn) => {
      const m = matchMedia(query);
      m.addEventListener('change', fn);
      return () => m.removeEventListener('change', fn);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
