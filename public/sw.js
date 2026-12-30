// Makes the app installable. It stores nothing and answers no request, so a signed-in page is never cached.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", () => self.clients.claim());
