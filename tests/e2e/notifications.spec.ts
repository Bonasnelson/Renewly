import { expect } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import en from "../../messages/en/notifications.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a notification opens its item and is read, and a snooze adds one reminder", async ({ page, context }, info) => {
  test.slow();
  await signIn(context, await testUser(info, "notices"));
  const name = `Permit ${Date.now()} (notice)`;
  const next = new Date().getFullYear() + 1;

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill(name);
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${next}-03-15`);
  await page.getByLabel(items.cost, { exact: true }).fill("10");
  await page.getByRole("button", { name: items.save }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  // A raised price is the one entry a database writes at once; the stand-in has its own for "(notice)".
  await page.getByRole("link", { name: items.edit, exact: true }).click();
  await page.getByLabel(items.cost, { exact: true }).fill("20");
  await page.getByRole("button", { name: items.save }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/notifications");
  await expect(page.getByRole("link", { name: new RegExp(`${en.title}.*${en.unread}`) })).toBeVisible();
  await page.getByRole("button", { name: new RegExp(`${next}|Permit`) }).first().click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.getByRole("button", { name: items.snooze.action, exact: true }).click();
  await page.getByLabel(items.snooze.options["3"]).check();
  await page.getByRole("button", { name: items.save }).click();
  await expect(page.getByText(items.snooze.tag)).toHaveCount(1);

  await page.goto("/en/notifications");
  await expect(page.getByRole("button", { name: en.markAll })).toHaveCount(0);
});
