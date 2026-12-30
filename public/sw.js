// Makes the app installable and shows pushed reminders. It stores nothing and answers no request,
// so a signed-in page is never cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", () => self.clients.claim());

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
