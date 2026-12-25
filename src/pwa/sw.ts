/// <reference lib="webworker" />
/**
 * The service worker (docs/specs/offline.md): keeps what play needs so that the site opens without a
 * network, and never replaces a running version by itself.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import type { ToWorker } from './messages.ts';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

/** large files that not everybody needs, and the caches they are kept in */
const LARGE = { 'rs-music': 'sounds/music/', 'rs-photo': 'photo/' };
const files = self.__WB_MANIFEST as PrecacheEntry[];
const cacheOf = (f: PrecacheEntry) => Object.entries(LARGE).find(([, under]) => f.url.startsWith(under))?.[0];

cleanupOutdatedCaches();
precacheAndRoute(files.filter((f) => !cacheOf(f)));
// the only page is /, whatever its parameters; other paths get the server's 404
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { allowlist: [/^\/(\?|$)/] }));

// Music and the photographs of a machine: kept once they were used, or all of them for those who installed the app. A file
// that another version changed has another key.
const large = new Map(files.filter(cacheOf).map((f) => [new URL(f.url, self.location.href).href, { cache: cacheOf(f)!, key: `${new URL(f.url, self.location.href).href}?v=${f.revision}` }]));
const track = async (url: string): Promise<Response> => {
  const { cache: name, key } = large.get(url)!;
  const cache = await caches.open(name);
  const kept = await cache.match(key);
  if (kept) return kept;
  const got = await fetch(url, { cache: 'no-cache' });
  // a full disk must not stop play
  if (got.status === 200) await cache.put(key, got.clone()).catch(() => undefined);
  return got;
};
registerRoute(({ url }) => large.has(url.href), ({ url }) => track(url.href));

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const now = new Set([...large.values()].map((f) => f.key));
      for (const name of Object.keys(LARGE)) {
        const cache = await caches.open(name);
        for (const r of await cache.keys()) if (!now.has(r.url)) await cache.delete(r);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (e) => {
  const m = e.data as ToWorker;
  if (m.type === 'switch') e.waitUntil(self.skipWaiting());
  if (m.type === 'switch-if-alone') {
    e.waitUntil(
      (async () => {
        // a window that was just closed, or this one before it loaded again, is still listed for a moment
        let alone = false;
        for (let i = 0; i < 4 && !alone; i++) {
          if (i) await new Promise((r) => setTimeout(r, 250));
          alone = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).length <= 1;
        }
        e.ports[0]?.postMessage(alone);
        if (alone) await self.skipWaiting();
      })(),
    );
  }
  // one after another: play goes on meanwhile
  if (m.type === 'keep-large') e.waitUntil((async () => { for (const url of large.keys()) await track(url).catch(() => undefined); })());
});
