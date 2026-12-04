const BASE = self.registration.scope;
const CACHE = "ilac-takip-shell-v15";
let hadPreviousWorker = false;
const ASSETS = [
  "./",
  "./index.html",
  "./manifest.webmanifest?v=3",
  "./styles.css?v=17",
  "./app.js?v=19",
  "./icons/icon-192.png",
  "./icons/icon-512.png"
].map(path => new URL(path, BASE).href);

self.addEventListener("install", event => {
  hadPreviousWorker = Boolean(self.registration.active);
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => (key.startsWith("ilac-hatirlatici-shell-") || key.startsWith("ilac-takip-pwa-") || key.startsWith("ilac-takip-shell-")) && key !== CACHE)
      .map(key => caches.delete(key)));
    await self.clients.claim();
    if (hadPreviousWorker) {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const client of windows) client.postMessage({ type: "APP_UPDATE_READY", version: CACHE });
    }
  })());
});
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin || !url.href.startsWith(BASE)) return;
  if (request.mode === "navigate") {
    event.respondWith((async () => {
      try {
        const response = await fetch(request, { cache: "no-store" });
        if (response.ok) {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(cache => cache.put(new URL("index.html", BASE).href, copy)));
        }
        return response;
      } catch {
        return (await caches.match(new URL("index.html", BASE).href)) || Response.error();
      }
    })());
    return;
  }
  event.respondWith((async () => {
    const cached = await caches.match(request);
    try {
      const response = await fetch(request, { cache: "no-store" });
      if (response.ok) event.waitUntil(caches.open(CACHE).then(cache => cache.put(request, response.clone())));
      return response;
    } catch {
      return cached || Response.error();
    }
  })());
});
self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "./", BASE).href;
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if ("focus" in client) { await client.focus(); return; }
    }
    if (self.clients.openWindow) await self.clients.openWindow(target);
  })());
});
