import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { routing } from "@/i18n/routing";
import { screens } from "@/messages/screens";

function texts(node: unknown, path: string): [string, unknown][] {
  if (typeof node !== "object" || node === null) return [[path, node]];
  return Object.entries(node).flatMap(([key, child]) => texts(child, `${path}.${key}`));
}

const read = (locale: string, screen: string) =>
  JSON.parse(readFileSync(`messages/${locale}/${screen}.json`, "utf8"));

test.each(routing.locales)("%s has one message file per screen", (locale) => {
  const files = readdirSync(`messages/${locale}`).map((f) => f.replace(/\.json$/, ""));
  expect(files.sort()).toEqual([...screens].sort());
});

test.each(screens)("every text of %s exists in every language", (screen) => {
  const perLocale = routing.locales.map((locale) => texts(read(locale, screen), screen));
  const keys = perLocale.map((entries) => entries.map(([key]) => key).sort());
  for (const other of keys) expect(other).toEqual(keys[0]);
  for (const [key, value] of perLocale.flat()) {
    expect(typeof value === "string" && value.trim() !== "", `${key} is empty`).toBe(true);
  }
});
