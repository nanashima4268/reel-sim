/// <reference lib="webworker" />
/**
 * The service worker (docs/specs/offline.md): keeps what play needs so that the site opens without a
 * network, and never replaces a running version by itself.
 */
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute, type PrecacheEntry } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import type { ToWorker } from './messages.ts';

declare const self: ServiceWorkerGlobalScope & { __WB_MANIFEST: (PrecacheEntry | string)[] };

const MUSIC = 'rs-music';
const files = self.__WB_MANIFEST as PrecacheEntry[];
const isMusic = (f: PrecacheEntry) => f.url.startsWith('sounds/music/');

cleanupOutdatedCaches();
precacheAndRoute(files.filter((f) => !isMusic(f)));
// the only page is /, whatever its parameters; other paths get the server's 404
registerRoute(new NavigationRoute(createHandlerBoundToURL('index.html'), { allowlist: [/^\/(\?|$)/] }));

// Music is large: kept once it has played, or all of it for those who installed the app. A track that
// another version changed has another key.
const music = new Map(files.filter(isMusic).map((f) => [new URL(f.url, self.location.href).href, `${new URL(f.url, self.location.href).href}?v=${f.revision}`]));
const track = async (url: string): Promise<Response> => {
  const key = music.get(url)!;
  const cache = await caches.open(MUSIC);
  const kept = await cache.match(key);
  if (kept) return kept;
  const got = await fetch(url, { cache: 'no-cache' });
  // a full disk must not stop the music
  if (got.status === 200) await cache.put(key, got.clone()).catch(() => undefined);
  return got;
};
registerRoute(({ url }) => music.has(url.href), ({ url }) => track(url.href));

self.addEventListener('activate', (e) => {
  e.waitUntil(
    (async () => {
      const cache = await caches.open(MUSIC);
      const now = new Set(music.values());
      for (const r of await cache.keys()) if (!now.has(r.url)) await cache.delete(r);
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
  if (m.type === 'keep-music') e.waitUntil((async () => { for (const url of music.keys()) await track(url).catch(() => undefined); })());
});
