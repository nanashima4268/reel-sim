import { useSyncExternalStore } from 'react';
import type { Store } from '../bridge.ts';

export function useStore<T>(s: Store<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** a phone held upright; the same query as the `phone:` variant in theme.css */
export const PHONE = '(max-width: 730px) and (min-height: 521px)';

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
