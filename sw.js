// Route 66: сторінки завжди беруться свіжими з сервера (без старих копій у телефоні).
// Без інтернету — показуємо те, що є в кеші браузера.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (u.origin !== location.origin) return;
  if (r.mode === 'navigate' || /\/version\.txt$/.test(u.pathname)) {
    e.respondWith(fetch(r, { cache: 'no-store' }).catch(() => fetch(r)));
  }
});
