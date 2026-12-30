import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import analytics from "../../messages/en/analytics.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a price change shows with its percent, and a payment can be recorded and removed", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const save = page.getByRole("button", { name: items.save, exact: true });
  const name = `Licence ${Date.now()}`;

  await page.goto("/en/items/new");
  await field(items.name).fill(name);
  await field(items.dueDate).fill(`${next}-04-02`);
  await field(items.cost).fill("10");
  await save.click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const item = page.url();

  await page.getByText(items.money.record, { exact: true }).click();
  await expect(field(items.money.amount)).toHaveValue("10");
  await field(items.money.amount).fill("abc");
  await page.getByRole("button", { name: items.money.save, exact: true }).click();
  await expect(page.getByText(items.money.wrongAmount)).toBeVisible();
  await expect(field(items.money.amount)).toHaveValue("abc");
  await field(items.money.amount).fill("9.50");
  await page.getByRole("button", { name: items.money.save, exact: true }).click();
  const payments = page.getByRole("list", { name: items.money.payments });
  await expect(payments).toContainText("$9.50 paid");
  await expect(payments).toContainText(`for Apr 2, ${next}`);

  await page.goto(`${item.split("?")[0]}/edit`);
  await field(items.cost).fill("12");
  await save.click();
  await expect(page.getByRole("list", { name: items.money.prices })).toContainText("$12.00 (+20%)");
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);


  await page.goto("/en/analytics");
  const spent = page.getByRole("table", { name: analytics.spentTitle });
  await expect(spent.getByRole("row").filter({ hasText: "$9.50" })).toBeVisible();
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

  await page.goto(item);
  await page.getByRole("button", { name: items.money.remove }).click();
  await expect(payments).toHaveCount(0);
});
