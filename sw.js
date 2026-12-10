// 📱 The app's service worker (pwa.js registers it). It makes the site installable as an app and shows /offline.html when there is
// no connection. It does NOT keep copies of pages, lessons or anything signed in: every page and every /api call always comes from
// the live site, so trainees always see the latest version and nobody's data is stored on the phone. Only the offline page and the
// app icons are kept. Bump VERSION when offline.html or the icons change.
const VERSION = 'tvc-app-v1';
const KEEP = ['/offline.html', '/img/app/icon-192.png', '/img/app/icon-512.png', '/img/virtual-circle-round.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(VERSION).then((c) => c.addAll(KEEP)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSION).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
    const r = e.request;
    if (r.method !== 'GET' || new URL(r.url).origin !== location.origin) return;
    // a page: always from the network; offline, the offline page
    if (r.mode === 'navigate') { e.respondWith(fetch(r).catch(() => caches.match('/offline.html'))); return; }
    // the few kept files: from the keep, else the network
    if (KEEP.includes(new URL(r.url).pathname)) e.respondWith(caches.match(r).then((hit) => hit || fetch(r)));
});
