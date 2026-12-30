import { expect } from "@playwright/test";
import en from "../../messages/en/bulk.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("picked items are changed together, or none when one changed elsewhere", async ({ page, context }, info) => {
  test.slow();
  await signIn(context, await testUser(info, "items"));
  const group = `Bulk ${Date.now()}`;
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  for (const name of [`${group} A`, `${group} B`]) {
    await page.goto("/en/items/new");
    await field(items.name).fill(name);
    await field(items.dueDate).fill(`${next}-04-02`);
    await page.getByRole("button", { name: items.save, exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }

  const list = `/en/items?q=${encodeURIComponent(group)}`;
  const rows = page.getByRole("link", { name: new RegExp(group) });
  const select = (label: string, on = page) => on.getByRole("combobox", { name: label, exact: true });
  const all = field(en.selectAll);
  const apply = page.getByRole("button", { name: en.apply, exact: true });
  await page.goto(list);
  await expect(apply).toHaveCount(0);

  await all.check();
  await expect(page.getByText("2 selected")).toBeVisible();
  await select(en.action).selectOption("move_dates");
  await field(en.days).fill("10");
  await apply.click();
  await expect(page.getByText("Done for 2 items.")).toBeVisible();
  await expect(rows.filter({ hasText: `Apr 12, ${next}` })).toHaveCount(2);
  await expect(all).not.toBeChecked();

  // One of the two changes in another window: the whole change is refused.
  await all.check();
  const other = await context.newPage();
  await other.goto(list);
  await other.getByLabel(`Select ${group} A`, { exact: true }).check();
  await select(en.action, other).selectOption("category");
  await select(en.category, other).selectOption("insurance");
  await other.getByRole("button", { name: en.apply, exact: true }).click();
  await expect(other.getByText("Done for 1 item.")).toBeVisible();
  await other.close();
  await select(en.action).selectOption("delete");
  await apply.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Delete 2 items?" })).toBeVisible();
  await dialog.getByRole("button", { name: en.actions.delete, exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: `${en.nothing} ${en.errors.changed}` })).toBeVisible();
  await expect(rows).toHaveCount(2);

  // The ticks stay, on the new versions. Offline, nothing can be sent.
  await context.setOffline(true);
  await expect(apply).toBeDisabled();
  await context.setOffline(false);
  await apply.click();
  await dialog.getByRole("button", { name: en.keep, exact: true }).click();
  await expect(rows).toHaveCount(2);
  await apply.click();
  await dialog.getByRole("button", { name: en.actions.delete, exact: true }).click();
  await expect(page.getByText("Done for 2 items.")).toBeVisible();
  await expect(rows).toHaveCount(0);
});
