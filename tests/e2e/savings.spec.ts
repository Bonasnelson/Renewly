import { expect } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import en from "../../messages/en/savings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("the simulator and two plans give the sums worked by hand, and nothing is saved", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const name = `Video ${Date.now()}`;
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  await page.goto("/en/items/new");
  await field(items.name).fill(name);
  await field(items.dueDate).fill(`${next}-04-02`);
  await field(items.cost).fill("16.49");
  await page.getByRole("combobox", { name: items.repeats, exact: true }).selectOption("month");
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/analytics");
  await page.getByRole("link", { name: en.title, exact: true }).click();
  const simulator = page.getByRole("region", { name: en.simulator.title });
  // 16.49 a month is 197.88 a year.
  const choice = simulator.getByRole("combobox", { name: new RegExp(`^${name}, CA\\$197\\.88 a year`) });
  await choice.selectOption("stop");
  await expect(simulator).toContainText("CA$197.88 less a year");
  await choice.selectOption("change");
  await simulator.getByLabel(en.simulator.price).fill("150");
  await simulator.getByRole("combobox", { name: en.simulator.billed, exact: true }).selectOption("year");
  await expect(simulator).toContainText("CA$47.88 less a year");

  const plans = page.getByRole("region", { name: en.compare.title });
  await plans.getByRole("group", { name: en.compare.planA }).getByLabel(en.compare.price).fill("12.99");
  await plans.getByRole("group", { name: en.compare.planB }).getByLabel(en.compare.price).fill("129");
  await expect(plans).toContainText("Plan B costs CA$26.88 less a year.");

  await page.reload();
  await expect(choice).toHaveValue("keep");

  // A second item with a like name and a notice period: it shows as an overlap and in the planner.
  await page.goto("/en/items/new");
  await field(items.name).fill(`${name} premium`);
  await field(items.dueDate).fill(`${next}-04-02`);
  await field(items.optional.replace("{label}", items.noticeDays)).fill("30");
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: `${name} premium` })).toBeVisible();
  await page.goto("/en/analytics/savings");
  await expect(page.getByRole("region", { name: en.overlap.title })).toContainText(en.overlap.name);
  // 30 days before April 2 is March 3: March has 31 days.
  await expect(page.getByRole("region", { name: en.planner.title })).toContainText(`Cancel by Mar 3, ${next}`);
});
