import { readFileSync } from "node:fs";
import { expect, test } from "vitest";

test("the service worker stores nothing and answers no request", () => {
  const source = readFileSync("public/sw.js", "utf8");
  const events: string[] = [];
  const self = { addEventListener: (name: string) => events.push(name), skipWaiting() {}, clients: { claim() {} } };
  new Function("self", source)(self);
  expect(events.sort()).toEqual(["activate", "install"]);
  expect(source).not.toMatch(/caches|indexedDB|importScripts/);
});
