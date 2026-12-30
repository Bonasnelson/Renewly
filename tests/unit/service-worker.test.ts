import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

const source = readFileSync("public/sw.js", "utf8");

type Listener = (event: object) => void;

/** Runs the worker against a browser that records what it was asked to show and open. */
function worker() {
  const listeners: Record<string, Listener> = {};
  const shown: [string, NotificationOptions][] = [];
  const opened: string[] = [];
  const self = {
    addEventListener: (name: string, listener: Listener) => (listeners[name] = listener),
    skipWaiting() {},
    location: { origin: "https://renewly.test" },
    registration: { showNotification: async (title: string, options: NotificationOptions) => void shown.push([title, options]) },
    clients: { claim() {}, openWindow: async (url: string) => void opened.push(url) },
  };
  new Function("self", source)(self);
  const send = async (name: string, event: object) => {
    let done: Promise<unknown> | undefined;
    listeners[name]({ ...event, waitUntil: (promise: Promise<unknown>) => (done = promise) });
    await done;
  };
  return { listeners, shown, opened, send };
}

test("the service worker stores nothing and answers no request", () => {
  expect(Object.keys(worker().listeners).sort()).toEqual(["activate", "install", "notificationclick", "push"]);
  expect(source).not.toMatch(/caches|indexedDB|importScripts/);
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
