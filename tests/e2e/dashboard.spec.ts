import { expect } from "@playwright/test";
import calendar from "../../messages/en/calendar.json" with { type: "json" };
import en from "../../messages/en/dashboard.json" with { type: "json" };
import analytics from "../../messages/en/analytics.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a decision is taken on the dashboard and undone, and a figure opens its list", async ({ page, context }, info) => {
  test.slow();
  await signIn(context, await testUser(info, "dashboard"));
  const name = `Dashboard ${Date.now()}`;
  const due = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10);
  const field = (label: string) => page.getByLabel(label, { exact: true });

  await page.goto("/en/dashboard");
  await expect(page.getByText(en.empty)).toBeVisible();

  await page.goto("/en/items/new");
  await field(items.name).fill(name);
  await field(items.dueDate).fill(due);
  await field(items.cost).fill("12.50");
  await page.locator('select[name="repeat"]').selectOption("month");
  await field(items.autoRenew).check();
  await page.getByRole("button", { name: items.save }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/dashboard");
  const decision = page.getByRole("heading", { name: "1 date needs a decision" });
  await expect(decision).toBeVisible();
  await expect(page.getByText(en.noDevice)).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/dashboard-${info.project.name}.png`, fullPage: true });

  // The figure and the list it opens count the same.
  await page.getByRole("link", { name: `${en.active} 1` }).click();
  await expect(page.getByRole("heading", { name: `${en.lists.active} (1)` })).toBeVisible();
  await page.getByRole("link", { name: en.close }).click();

  // Amounts due ahead open the items they are made of.
  await page.getByRole("link", { name: new RegExp(`^${en.amounts30}.*12\\.50`) }).click();
  await expect(page.getByRole("heading", { name: `${en.lists.amounts30} (1)` })).toBeVisible();
  await page.getByRole("link", { name: en.close }).click();

  // The row leaves once it is handled, and its Undo bar stays.
  await page.getByRole("button", { name: items.outcomes.keep, exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: items.outcomes.confirm }).click();
  await expect(page.getByRole("heading", { name: "Nothing needs a decision" })).toBeVisible();
  const undo = page.getByRole("button", { name: items.outcomes.undo });
  await expect(undo).toBeVisible();

  // Kept before it passed: the calendar still shows the date.
  const calendarPage = await context.newPage();
  await calendarPage.goto("/en/calendar");
  if (due.slice(0, 7) !== new Date().toISOString().slice(0, 7)) await calendarPage.getByRole("button", { name: calendar.next, exact: true }).click();
  await expect(calendarPage.getByText(calendar.keptWord, { exact: true }).first()).toBeVisible();
  await calendarPage.close();

  await undo.click();
  await expect(decision).toBeVisible();

  await page.goto("/en/analytics");
  await expect(page.getByRole("heading", { name: analytics.ahead })).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/analytics-${info.project.name}.png`, fullPage: true });
});
