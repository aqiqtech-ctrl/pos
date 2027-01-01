// Aqiq POS: sw.js, lets the site install as an app and open on a weak connection.
// It always asks the internet first, so a new upload to GitHub reaches every device
// on the next open. The saved copy is used only when there is no connection.
// Orders, sign-in and payments never go through it.
const CACHE = "aqiq-pos-1";
const LIBS = ["cdn.jsdelivr.net", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(
  caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim())
));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  const mine = url.origin === location.origin;
  if (e.request.method !== "GET" || (!mine && !LIBS.includes(url.hostname))) return;
  if (mine && /\/(menu|delamo|my-orders)\.html$/.test(url.pathname)) return; // customer pages are normal web pages
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = mine ? url.origin + (url.pathname === "/" ? "/index.html" : url.pathname) : e.request;
    try {
      const res = await fetch(e.request);
      if ((res.ok && !res.redirected) || res.type === "opaque") e.waitUntil(cache.put(key, res.clone()).catch(() => {}));
      return res;
    } catch (err) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw err;
    }
  })());
});
