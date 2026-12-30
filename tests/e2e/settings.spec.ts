import { expect } from "@playwright/test";
import en from "../../messages/en/settings.json" with { type: "json" };
import fr from "../../messages/fr/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("saved settings are seen on another device", async ({ page, context, browser }, info) => {
  const email = await testUser(info, "save");
  await signIn(context, email);
  await page.goto("/en/settings");
  await page.getByLabel(en.language).selectOption("fr");
  await page.getByLabel(en.timezone).selectOption("America/Halifax");
  await page.getByLabel(en.theme).selectOption("dark");
  await page.getByLabel(en.currency).selectOption("USD");
  await page.getByLabel(en.reminderTime).fill("07:30");
  await page.getByLabel(en.daysLong).fill("2, 10");
  await page.getByRole("button", { name: en.save }).click();
  await expect(page).toHaveURL(/\/fr\/settings/);
  await expect(page.getByRole("status")).toHaveText(fr.saved);

  const other = await browser.newContext();
  await signIn(other, email);
  const second = await other.newPage();
  await second.goto("/en/settings");
  await expect(second.getByLabel(en.language)).toHaveValue("fr");
  await expect(second.getByLabel(en.timezone)).toHaveValue("America/Halifax");
  await expect(second.getByLabel(en.theme)).toHaveValue("dark");
  await expect(second.locator("html")).toHaveCSS("color-scheme", "dark");
  await expect(second.getByLabel(en.currency)).toHaveValue("USD");
  await expect(second.getByLabel(en.reminderTime)).toHaveValue("07:30");
  await expect(second.getByLabel(en.daysLong)).toHaveValue("10, 2");
  await other.close();
});

test("a failed save says so and keeps the choices", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "fail"));
  await page.goto("/en/settings");
  await page.route("**/en/settings", (route) =>
    route.request().method() === "POST" ? route.abort() : route.continue(),
  );
  await page.getByLabel(en.timezone).selectOption("America/Regina");
  await page.getByRole("button", { name: en.save }).click();
  await expect(page.getByRole("alert").filter({ hasText: en.failed })).toBeVisible();
  await expect(page.getByLabel(en.timezone)).toHaveValue("America/Regina");
});

test("after sign out, Back shows no private page", async ({ page, context }, info) => {
  const email = await testUser(info, "signout");
  await signIn(context, email);
  await page.goto("/en/items");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByText(email)).toBeVisible();
  await page.getByRole("button", { name: en.signOut, exact: true }).click();
  await expect(page).toHaveURL("/en");

  await page.goBack();
  await expect(page).toHaveURL(/\/en(\?next=.*)?$/);
  await expect(page.getByText(email)).toBeHidden();
  await page.goto("/en/settings");
  await expect(page).toHaveURL("/en?next=%2Fen%2Fsettings");
});
