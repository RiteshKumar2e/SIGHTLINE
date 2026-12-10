/*
 * Keeps the application's own static files only. Camera frames, uploads, results and reports are never cached,
 * so nothing old can appear as current. Without a connection the offline page says so.
 */
const CACHE = "sightline-static-1";
const SHELL = ["/offline.html", "/offline.css", "/favicon.svg", "/icons/icon-192.png"];

self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((names) => Promise.all(names.filter((n) => n !== CACHE).map((n) => caches.delete(n)))).then(() => self.clients.claim()));
});

self.addEventListener("fetch", (e) => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== location.origin || /^\/(api|socket\.io)\//.test(url.pathname)) return;
  if (request.mode === "navigate") { e.respondWith(fetch(request).catch(() => caches.match("/offline.html"))); return; }
  if (!url.pathname.startsWith("/assets/")) return; // file names there change whenever the content does
  e.respondWith(caches.match(request).then((hit) => hit ?? fetch(request).then(async (r) => {
    if (r.ok) {
      const copy = r.clone(), cache = await caches.open(CACHE);
      await cache.put(request, copy);
      const keys = (await cache.keys()).filter((k) => new URL(k.url).pathname.startsWith("/assets/"));
      await Promise.all(keys.slice(0, Math.max(keys.length - 60, 0)).map((k) => cache.delete(k)));
    }
    return r;
  })));
});
