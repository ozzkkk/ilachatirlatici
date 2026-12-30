const BASE = self.registration.scope;
// Sürüm numarası tek kaynaktan gelir (version.json → tools/set-version.mjs).
// app.js servis çalışanını ./sw.js?v=<sürüm> olarak kaydeder; cache adı buradan türetilir,
// böylece elle güncellenmesi gereken ayrı bir cache sürümü kalmaz.
const BUILD = new URL(self.location.href).searchParams.get("v") || "dev";
const CACHE = "ilac-takip-shell-" + BUILD;
let hadPreviousWorker = false;
const ASSETS = [
  "./",
  "./index.html",
  "./privacy.html",
  "./manifest.webmanifest?v=2026.12.25.67",
  "./styles.css?v=2026.12.25.67",
  "./common.js?v=2026.12.25.67",
  "./settings.js?v=2026.12.25.67",
  "./theme.js?v=2026.12.25.67",
  "./lock.js?v=2026.12.25.67",
  "./reminders.js?v=2026.12.25.67",
  "./app.js?v=2026.12.25.67",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./assets/fonts/DejaVuSans-TR.ttf"
].map(path => new URL(path, BASE).href);

self.addEventListener("install", event => {
  hadPreviousWorker = Boolean(self.registration.active);
  // Varlıkları tek tek ön yükle: biri 404 verirse install düşmesin, kalanlar önbelleğe girsin.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await Promise.all(ASSETS.map(async url => {
      try { await cache.add(url); }
      catch (error) { console.warn("Varlık ön yüklenemedi:", url, error); }
    }));
    await self.skipWaiting();
  })());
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
// OCR/PDF/Excel kütüphaneleri CDN'den gelir. İlk indirmeden sonra önbellekten
// sunulur; böylece çevrimdışıyken de (veya CDN yavaşken) özellikler çalışır.
const CDN_HOSTS = ["cdn.jsdelivr.net", "cdnjs.cloudflare.com"];
const CDN_CACHE = "ilac-takip-cdn-v1";
self.addEventListener("fetch", event => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method === "GET" && CDN_HOSTS.includes(url.hostname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CDN_CACHE);
      const cached = await cache.match(request);
      if (cached) {
        // Arka planda tazele, kullanıcıyı bekletme.
        event.waitUntil(fetch(request).then(response => {
          if (response && response.ok) return cache.put(request, response.clone());
        }).catch(() => {}));
        return cached;
      }
      try {
        const response = await fetch(request);
        if (response && response.ok) event.waitUntil(cache.put(request, response.clone()));
        return response;
      } catch (error) {
        return cached || Response.error();
      }
    })());
    return;
  }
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
