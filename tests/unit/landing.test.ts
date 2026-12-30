import { expect, test } from "vitest";
import { landingPath, type Profile, type Visit } from "@/lib/auth/landing";

const visit: Visit = { locale: "en", browserLanguage: "fr", timezone: "America/Halifax" };
const fresh: Profile = { language: "en", saved_at: null };
const saved: Profile = { language: "fr", saved_at: "2026-01-01T00:00:00Z" };

function store(profile: Profile | null, ...results: ({ code?: string } | null)[]) {
  const saves: string[][] = [];
  return {
    saves,
    read: async () => profile,
    save: async (language: string, timezone: string) => {
      saves.push([language, timezone]);
      return results.shift() ?? null;
    },
  };
}

test("first sign-in saves the browser's language and timezone, and starts onboarding in that language", async () => {
  const profiles = store(fresh);
  expect(await landingPath(profiles, visit)).toBe("/fr/onboarding");
  expect(profiles.saves).toEqual([["fr", "America/Halifax"]]);
});

test("a timezone the database does not know is saved as Toronto", async () => {
  const profiles = store(fresh, { code: "22023" });
  expect(await landingPath(profiles, visit)).toBe("/fr/onboarding");
  expect(profiles.saves).toEqual([["fr", "America/Halifax"], ["fr", "America/Toronto"]]);
});

test("a browser that gives no timezone is saved as Toronto", async () => {
  const profiles = store(fresh);
  await landingPath(profiles, { ...visit, timezone: "" });
  expect(profiles.saves).toEqual([["fr", "America/Toronto"]]);
});

test("a later sign-in saves nothing and uses the saved language", async () => {
  const profiles = store(saved);
  expect(await landingPath(profiles, { ...visit, browserLanguage: "en" })).toBe("/fr/dashboard");
  expect(profiles.saves).toEqual([]);
});

test("the asked page wins, an outside address does not", async () => {
  expect(await landingPath(store(saved), { ...visit, next: "/en/settings" })).toBe("/en/settings");
  expect(await landingPath(store(saved), { ...visit, next: "//evil.example" })).toBe("/fr/dashboard");
});

test("a first sign-in starts onboarding even when a page was asked for", async () => {
  expect(await landingPath(store(fresh), { ...visit, next: "/en/settings" })).toBe("/fr/onboarding");
});

test("when the profile cannot be read or saved, the page's language is kept", async () => {
  expect(await landingPath(store(null), visit)).toBe("/en/dashboard");
  expect(await landingPath(store(fresh, { code: "P0002" }), visit)).toBe("/en/dashboard");
});
