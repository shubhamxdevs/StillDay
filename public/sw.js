// Private photos, API calls and account state are never put in Cache Storage.
const name = "stillday-offline-1";
self.addEventListener("install", (e) =>
  e.waitUntil(
    caches
      .open(name)
      .then((cache) => cache.add("/offline.html"))
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname !== "/" ||
    e.request.mode !== "navigate"
  )
    return;
  e.respondWith(fetch(e.request).catch(() => caches.match("/offline.html")));
});
