import { clientsClaim } from 'workbox-core';
import { precacheAndRoute, cleanupOutdatedCaches, createHandlerBoundToURL } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { flushAll } from './lib/syncEngine';

self.skipWaiting();
clientsClaim();
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST); // app shell works fully offline
registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html')));

// Background Sync: when connectivity returns, push every unsynced session straight from IndexedDB.
self.addEventListener('sync', (event) => {
  if (event.tag === 'statesync-push') event.waitUntil(flushAll());
});
