// Makes the app installable, shows pushed reminders, and answers a page that cannot load with the
// offline page. No signed-in page is cached: the three files kept here hold nobody's data.
// They are fetched at install only, so change the cache name when one of them changes.
const cacheName = "offline-1";
const offline = ["/offline.html", "/offline.css", "/offline.js"];
self.addEventListener("install", (event) => {
  self.skipWaiting();
  event.waitUntil(caches.open(cacheName).then((cache) => cache.addAll(offline)));
});
self.addEventListener("activate", () => self.clients.claim());
self.addEventListener("fetch", (event) => {
  const { origin, pathname } = new URL(event.request.url);
  const navigation = event.request.mode === "navigate";
  if (!navigation && !(origin === self.location.origin && offline.includes(pathname))) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(navigation ? "/offline.html" : pathname)));
});

self.addEventListener("push", (event) => {
  let message = {};
  try {
    message = event.data.json();
  } catch {
    // Shown anyway: the browser requires a notification for every push.
  }
  event.waitUntil(
    self.registration.showNotification(message.title || "Renewly", {
      body: message.body,
      tag: message.tag,
      icon: "/icons/icon-192.png",
      data: { url: message.url },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  // Only our own pages, whatever the message says.
  const url = new URL(event.notification.data?.url || "/", self.location.origin);
  event.waitUntil(self.clients.openWindow(url.origin === self.location.origin ? url.href : `${self.location.origin}/`));
});
