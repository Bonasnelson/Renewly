import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import settings from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("a rule is added from a suggestion or the form, and removed", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const words = settings.rules;
  const list = page.getByRole("list", { name: words.yours });

  await page.goto("/en/settings");
  await page.getByRole("link", { name: words.link }).click();
  await expect(page.getByRole("heading", { level: 1, name: words.title })).toBeVisible();
  await page.getByRole("button", { name: `Add: ${items.categories.insurance}: 30 days before` }).click();
  await expect(list).toContainText(`${items.categories.insurance}: 30 days before`);

  const amount = page.getByLabel(words.costOver, { exact: true });
  await page.getByRole("combobox", { name: items.category }).selectOption("memberships");
  await amount.fill("a lot");
  await page.getByRole("button", { name: words.save, exact: true }).click();
  await expect(page.getByText(words.errors.cost)).toBeVisible();
  await expect(amount).toHaveValue("a lot");
  await amount.fill("100");
  await page.getByLabel(words.daysBefore, { exact: true }).fill("10");
  await page.getByLabel(words.repeatDaily).check();
  await page.getByRole("button", { name: words.save, exact: true }).click();
  await expect(list).toContainText(`${items.categories.memberships} · over CA$100.00: 10 days before, then daily`);
  await clean(page);

  for (let left = 2; left > 0; left--) {
    await list.locator("summary").first().click();
    await list.getByRole("button", { name: words.remove }).first().click();
    await expect(page.locator("li", { has: page.getByText(words.removeHint) })).toHaveCount(left - 1);
  }
  await expect(page.getByText(words.none)).toBeVisible();
});

test("a checklist step is added, ticked and removed", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const words = items.checklist;
  const name = `Permit ${Date.now()}`;

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill(name);
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${new Date().getFullYear() + 1}-04-02`);
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.getByLabel(words.new, { exact: true }).fill("Send the form");
  await page.getByRole("button", { name: words.add, exact: true }).click();
  const step = page.getByRole("checkbox", { name: "Send the form" });
  await step.click();
  await expect(step).toBeChecked();
  await page.reload();
  await expect(step).toBeChecked();
  await clean(page);
  await page.getByRole("button", { name: "Remove step: Send the form" }).click();
  await expect(step).toHaveCount(0);
});
