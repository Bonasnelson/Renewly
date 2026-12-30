import { expect, test } from "vitest";
import { isPrivate, returnPath } from "@/lib/auth/return-path";

test.each(["/en/items", "/fr/settings", "/en/items/42", "/fr/items?view=all", "/en/dashboard?list=overdue", "/fr/analytics"])(
  "%s is a place to come back to",
  (path) => expect(returnPath(path)).toBe(path),
);

test.each([
  "https://evil.example/en/items",
  "//evil.example",
  "/\\evil.example",
  "javascript:alert(1)",
  "/en/items/../../evil",
  "/en/items\n/x",
  "/en/privacy",
  "/en/itemsx",
  "/de/items",
  "",
  undefined,
  ["/en/items"],
])("ignored as a return address: %j", (value) => expect(returnPath(value)).toBeUndefined());

test("private pages are recognised however the address is written", () => {
  expect(isPrivate("/en/items")).toBe(true);
  expect(isPrivate("/fr/settings/")).toBe(true);
  expect(isPrivate("/en/%69tems")).toBe(true);
  expect(isPrivate("/en")).toBe(false);
  expect(isPrivate("/en/privacy")).toBe(false);
  expect(isPrivate("/%E0%A4%A")).toBe(false); // not decodable, must not throw
});
