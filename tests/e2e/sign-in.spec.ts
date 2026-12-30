import { expect } from "@playwright/test";
import en from "../../messages/en/sign-in.json" with { type: "json" };
import fr from "../../messages/fr/sign-in.json" with { type: "json" };
import { baseURL } from "./env";
import { signIn, test, testUser } from "./helpers";

test("a private page leads to sign-in and remembers where to return", async ({ page }) => {
  await page.goto("/fr/settings");
  await expect(page).toHaveURL("/fr?next=%2Ffr%2Fsettings");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(fr.title);
});

test("a signed-in visitor returns to the asked page, never outside Renewly", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "return"));

  await page.goto("/en?next=%2Fen%2Fsettings");
  await expect(page).toHaveURL("/en/settings");

  for (const outside of ["//example.org", "https://example.org/en/items", "/en/items/../../.."]) {
    await page.goto(`/en?next=${encodeURIComponent(outside)}`);
    await expect(page).toHaveURL(/^http:\/\/localhost:3126\/(en|fr)\/dashboard$/);
  }
});

test("each sign-in message shows in both languages, with the button to retry", async ({ page }) => {
  for (const [locale, text] of [
    ["en", en],
    ["fr", fr],
  ] as const) {
    for (const message of ["closed", "offline", "stale", "listed"] as const) {
      await page.goto(`/${locale}?signin=${message}`);
      // Next's route announcer is also an alert, and empty.
      await expect(page.getByRole("alert").filter({ hasText: /\S/ })).toHaveText(text.errors[message]);
      await expect(page.getByRole("button", { name: "Google" })).toBeVisible();
    }
  }
});

test("without a connection to Google, a message and a retry", async ({ page }) => {
  await page.route("https://accounts.google.com/**", (route) => route.abort());
  await page.goto("/en");
  await expect(page.getByRole("alert").filter({ hasText: en.errors.offline })).toBeVisible();
  await expect(page.getByRole("button", { name: en.retry })).toBeVisible();
});

test("a forged token signs nobody in", async ({ page, context }) => {
  await page.goto("/en");
  await expect(page.getByRole("button", { name: "Google" })).toBeVisible();
  // The one-time value's cookie is set by now.
  const response = await page.request.post("/auth/google", {
    form: { credential: "forged.token.value" },
    headers: { origin: baseURL },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(303);
  expect(response.headers().location).toContain("/en?signin=closed");
  expect((await context.cookies()).filter((cookie) => cookie.name.startsWith("sb-"))).toEqual([]);
});
