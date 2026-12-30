import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import en from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("the calendar link is shown once, replaced, removed, and one item downloads", async ({ page, context, request }, info) => {
  test.slow();
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await signIn(context, await testUser(info, "feed"));
  const feed = en.calendar;
  const dialog = page.getByRole("dialog");
  const address = page.getByLabel(feed.address, { exact: true });

  await page.goto("/en/settings");
  await page.getByRole("button", { name: feed.make }).click();
  await expect(address).toHaveValue(/\/feed\/[0-9a-f]{32}\.ics$/);
  const first = await address.inputValue();
  await page.getByRole("button", { name: feed.copy, exact: true }).click();
  await expect(page.getByText(feed.copied)).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(first);
  await clean(page);
  // A calendar app has no session.
  expect((await request.get(first)).headers()["content-type"]).toContain("text/calendar");

  await page.reload();
  await expect(page.getByRole("button", { name: feed.replace })).toBeVisible();
  await expect(address).toHaveCount(0);

  await page.getByRole("button", { name: feed.replace }).click();
  await clean(page);
  await dialog.getByRole("button", { name: feed.replace }).click();
  await expect(address).toHaveValue(/\.ics$/);
  const second = await address.inputValue();
  expect((await request.get(first)).status()).toBe(404);
  expect((await request.get(second)).status()).toBe(200);

  await page.getByRole("button", { name: feed.remove }).click();
  await dialog.getByRole("button", { name: feed.remove }).click();
  await expect(page.getByRole("button", { name: feed.make })).toBeVisible();
  await expect(address).toHaveCount(0);
  expect((await request.get(second)).status()).toBe(404);

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill("Made-up passport");
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${new Date().getFullYear() + 1}-03-15`);
  await page.getByRole("button", { name: items.save }).click();
  const link = page.getByRole("link", { name: items.downloadCalendar });
  await expect(link).toBeVisible();
  await clean(page);
  const [download] = await Promise.all([page.waitForEvent("download"), link.click()]);
  expect(await readFile(await download.path(), "utf8")).toContain("SUMMARY:Made-up passport");
});
