import { expect } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import en from "../../messages/en/reports.json" with { type: "json" };
import settings from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a report lists what it sums and prints without the menu; account actions are listed", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const name = `Report ${Date.now()}`;
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const select = (label: string) => page.getByRole("combobox", { name: label, exact: true });
  await page.goto("/en/items/new");
  await field(items.name).fill(name);
  await field(items.dueDate).fill(`${next}-04-02`);
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/analytics");
  await page.getByRole("link", { name: en.title, exact: true }).click();
  await select(en.report).selectOption("obligations");
  await select(en.year).selectOption(String(next));
  await page.getByRole("button", { name: en.show, exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`report=obligations&year=${next}`));
  const row = page.getByRole("listitem").filter({ hasText: name });
  await expect(row).toContainText(`Apr 2, ${next}, open`);
  await expect(page.getByRole("row", { name: new RegExp(`^${en.entries}`) })).toContainText(/[1-9]/);

  await page.emulateMedia({ media: "print" });
  await expect(page.getByRole("navigation")).toBeHidden();
  await expect(page.getByRole("button", { name: en.print })).toBeHidden();
  await expect(row).toBeVisible();
  await page.emulateMedia({ media: "screen" });

  await page.goto("/en/settings");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: settings.data.json }).click();
  await download;
  await page.getByRole("link", { name: en.activity.title, exact: true }).click();
  await expect(page.getByRole("listitem").filter({ hasText: en.activity.kinds.export }).first()).toBeVisible();
});
