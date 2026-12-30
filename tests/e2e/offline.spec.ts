import { expect } from "@playwright/test";
import common from "../../messages/en/common.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import settings from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("offline, saving is off and the kept copy can be read; signing out removes it", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const save = page.getByRole("button", { name: items.save, exact: true });
  const name = `Insurance ${Date.now()}`;

  await page.goto("/en/items/new");
  await field(items.name).fill(name);
  await field(items.dueDate).fill(`${next}-04-02`);
  await field(items.notes + " (optional)").fill("policy drawer");
  await save.click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/settings");
  await field(settings.offline.keep).check();
  await expect(page.getByText(/^Copy saved/)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready);

  await page.goto("/en/items/new");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await expect(save).toBeEnabled();
  await context.setOffline(true);
  await expect(page.getByText(common.offline)).toBeVisible();
  await expect(save).toBeDisabled();

  await page.reload();
  await expect(page.getByRole("heading", { name: "You are offline" })).toBeVisible();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText(`April 2, ${next}`);
  await expect(page.locator("body")).not.toContainText("policy drawer");

  await context.setOffline(false);
  await page.goto("/en/settings");
  await page.getByRole("button", { name: settings.signOut, exact: true }).click();
  await expect(page).toHaveURL(/\/en$/);
  expect(await page.evaluate(() => localStorage.getItem("renewly-offline"))).toBeNull();
});
