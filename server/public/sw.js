/* Schedario – Offline-Cache. Netz zuerst: ein Update erscheint beim nächsten Öffnen; ohne Netz startet die App aus dem Cache. */
const CACHE = 'schedario-v2';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE && k.indexOf('recap-tts') !== 0).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const req = e.request;
  const u = new URL(req.url);
  // nur App-Dateien; Anfragen an den eigenen Server (/api/) gehen unverändert durch
  if (req.method !== 'GET' || u.origin !== self.location.origin || u.pathname.indexOf('/api/') >= 0) return;
  e.respondWith(caches.open(CACHE).then(async (cache) => {
    const cached = async () => (await cache.match(req, { ignoreSearch: true })) || (req.mode === 'navigate' ? await cache.match('./index.html') : null);
    let res = null;
    try { res = await fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }); } catch (err) { res = null; }
    if (res && res.ok) { cache.put(req, res.clone()); return res; }
    // Netz weg oder Fehlerseite (z. B. 404, während GitHub neu veröffentlicht): lieber die gespeicherte App zeigen
    return (await cached()) || res || Response.error();
  }));
});

// Erinnerungen vom eigenen Server
self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = { body: e.data ? e.data.text() : '' }; }
  const jobs = [self.registration.showNotification(d.title || 'Recap', { body: d.body || 'Zeit zum Wiederholen.', icon: 'icon-180.png', tag: 'schedario', data: { url: './' } })];
  if (typeof d.n === 'number' && self.navigator && self.navigator.setAppBadge) jobs.push(self.navigator.setAppBadge(d.n).catch(() => {}));
  e.waitUntil(Promise.all(jobs));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus();
    return self.clients.openWindow('./');
  }));
});
