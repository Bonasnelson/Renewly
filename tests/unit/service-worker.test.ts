import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const source = readFileSync("public/sw.js", "utf8");

type Listener = (event: object) => void;

/** Runs the worker against a browser that records what it was asked to show and open. */
function worker(online = true) {
  const listeners: Record<string, Listener> = {};
  const shown: [string, NotificationOptions][] = [];
  const opened: string[] = [];
  const cached: string[] = [];
  const caches = {
    open: async () => ({ addAll: async (files: string[]) => void cached.push(...files) }),
    match: async (file: string) => `cached ${file}`,
  };
  const fetch = async (request: { url: string }) => {
    if (!online) throw new TypeError("no connection");
    return `network ${request.url}`;
  };
  const self = {
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
    skipWaiting() {},
    location: { origin: "https://renewly.test" },
    registration: { showNotification: async (title: string, options: NotificationOptions) => void shown.push([title, options]) },
    clients: { claim() {}, openWindow: async (url: string) => void opened.push(url) },
  };
  new Function("self", "caches", "fetch", source)(self, caches, fetch);
  const send = async (name: string, event: object) => {
    let done: Promise<unknown> | undefined;
    listeners[name]({ ...event, waitUntil: (promise: Promise<unknown>) => (done = promise) });
    await done;
  };
  /** What the worker answers, or undefined when it leaves the request to the browser. */
  const ask = (path: string, mode = "cors", origin = "https://renewly.test") => {
    let answer: Promise<unknown> | undefined;
    listeners.fetch({ request: { url: `${origin}${path}`, mode }, respondWith: (promise: Promise<unknown>) => (answer = promise) });
    return answer;
  };
  return { listeners, shown, opened, cached, send, ask };
}

test("only the offline files are ever cached, never a page", async () => {
  const { cached, send, ask } = worker();
  await send("install", {});
  expect(cached).toEqual(["/offline.html", "/offline.css", "/offline.js"]);
  await expect(ask("/en/dashboard", "navigate")).resolves.toBe("network https://renewly.test/en/dashboard");
  expect(source).not.toMatch(/\.put\(|\.add\(|indexedDB|importScripts/);
});

test("a page that cannot load becomes the offline page; other requests are left alone", async () => {
  const { ask } = worker(false);
  await expect(ask("/en/dashboard", "navigate")).resolves.toBe("cached /offline.html");
  await expect(ask("/offline.js")).resolves.toBe("cached /offline.js");
  expect(ask("/en/settings/export/renewly.json")).toBeUndefined();
  expect(ask("/offline.js", "cors", "https://elsewhere.test")).toBeUndefined();
});

test("a pushed reminder is shown, and opens its item", async () => {
  const { shown, opened, send } = worker();
  const message = { title: "Renewly", body: "Passport: due soon", url: "/en/items/1", tag: "r-1" };
  await send("push", { data: { json: () => message } });
  expect(shown).toEqual([["Renewly", { body: "Passport: due soon", tag: "r-1", icon: "/icons/icon-192.png", data: { url: "/en/items/1" } }]]);

  let closed = false;
  await send("notificationclick", { notification: { data: { url: "/en/items/1" }, close: () => (closed = true) } });
  expect(closed).toBe(true);
  expect(opened).toEqual(["https://renewly.test/en/items/1"]);
});

test("a push that cannot be read still shows a notification", async () => {
  const { shown, send } = worker();
  await send("push", { data: null });
  expect(shown.map(([title]) => title)).toEqual(["Renewly"]);
});

test("a notification never opens another site", async () => {
  const { opened, send } = worker();
  for (const url of ["https://elsewhere.test/x", "//elsewhere.test/x", undefined]) {
    await send("notificationclick", { notification: { data: { url }, close() {} } });
  }
  expect(opened).toEqual(["https://renewly.test/", "https://renewly.test/", "https://renewly.test/"]);
});
