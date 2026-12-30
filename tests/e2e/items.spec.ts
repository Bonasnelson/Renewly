import { expect } from "@playwright/test";
import settings from "../../messages/en/settings.json" with { type: "json" };
import en from "../../messages/en/items.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("an item is added, found, changed, archived, restored and deleted", async ({ page, context }, info) => {
  test.slow();
  await signIn(context, await testUser(info, "items"));
  // Unique, so a repeated run against a database that keeps its rows still finds one.
  const name = `Lease 50% ${Date.now()}`;
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const save = page.getByRole("button", { name: en.save });

  await page.goto("/en/items");
  await page.getByRole("link", { name: en.add, exact: true }).first().click();
  await field(en.cost).fill("12,5x");
  await field(en.name).fill(name);
  await save.click();
  // Refused, and what was typed is still there.
  await expect(page.getByText(en.errors.due_date)).toBeVisible();
  await expect(page.getByText(en.errors.cost)).toBeVisible();
  await expect(field(en.name)).toHaveValue(name);

  await field(en.cost).fill("12.50");
  await field(en.dueDate).fill("2020-03-15");
  await save.click();
  await expect(page.getByText(en.errors.past)).toBeVisible();
  await field(en.dueDate).fill(`${next}-03-15`);
  await save.dblclick();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  await expect(page.getByText(`March 15, ${next}`).first()).toBeVisible();

  await page.goto("/en/items");
  await field(en.search).fill("no such thing");
  await page.getByRole("button", { name: en.apply, exact: true }).click();
  await expect(page.getByText(en.noMatch)).toBeVisible();
  await field(en.search).fill("50%");
  await page.getByRole("button", { name: en.apply, exact: true }).click();
  await expect(page.getByRole("link", { name: new RegExp(name) })).toHaveCount(1);
  await page.getByRole("link", { name: new RegExp(name) }).click();

  await page.getByRole("link", { name: en.edit, exact: true }).click();
  await expect(field(en.name)).toHaveValue(name);
  await field(en.name).fill(`${name} changed`);
  await save.click();
  await expect(page.getByRole("heading", { level: 1, name: `${name} changed` })).toBeVisible();

  // Renewed, undone from the bar, cancelled, then corrected from the history.
  const main = page.getByRole("button", { name: en.outcomes.paid, exact: true });
  await main.click();
  await field(en.outcomes.nextDate).fill(`${next + 1}-03-15`);
  await page.getByRole("button", { name: en.outcomes.confirm }).click();
  await expect(page.getByText(`March 15, ${next + 1}`).first()).toBeVisible();
  await page.getByRole("button", { name: en.outcomes.undo }).click();
  await expect(page.getByText(`March 15, ${next}`).first()).toBeVisible();
  await page.getByText(en.outcomes.more, { exact: true }).click();
  await page.getByRole("button", { name: en.outcomes.cancelled, exact: true }).click();
  await expect(page.getByText(en.outcomes.cancelledBody)).toBeVisible();
  await page.getByRole("button", { name: en.outcomes.confirm }).click();
  await expect(main).toHaveCount(0);
  await page.getByRole("button", { name: en.outcomes.correct }).click();
  await expect(main).toBeVisible();

  await page.getByRole("button", { name: en.archive }).click();
  await expect(page.getByRole("button", { name: en.restore })).toBeVisible();
  await page.getByRole("button", { name: en.restore }).click();
  await expect(page.getByRole("button", { name: en.archive })).toBeVisible();

  await page.getByRole("button", { name: en.delete }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(`${name} changed`);
  await dialog.getByRole("button", { name: en.delete }).click();
  await expect(page).toHaveURL(/\/en\/items$/);
  await expect(page.getByText(`${name} changed`)).toHaveCount(0);
});

test("notice period, contract end and free trial are saved and shown", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const optional = (label: string) => field(en.optional.replace("{label}", label));
  const save = page.getByRole("button", { name: en.save });

  await page.goto("/en/items/new");
  await field(en.name).fill(`Trial ${Date.now()}`);
  await field(en.dueDate).fill(`${next}-03-15`);
  await optional(en.noticeDays).fill("400");
  await save.click();
  await expect(page.getByText(en.errors.notice_days)).toBeVisible();
  await optional(en.noticeDays).fill("10");
  await expect(page.getByText(en.noticeFrom.replace("{date}", `March 5, ${next}`))).toBeVisible();
  await optional(en.contractEnd).fill(`${next}-12-31`);
  await field(en.freeTrial).check();
  await save.click();

  await expect(page.getByText(en.cancelBy.replace("{date}", `March 5, ${next}`))).toBeVisible();
  await expect(page.getByText(en.contractEnds.replace("{date}", `December 31, ${next}`))).toBeVisible();
  await page.getByRole("link", { name: en.edit, exact: true }).click();
  await expect(optional(en.noticeDays)).toHaveValue("10");
  await expect(optional(en.contractEnd)).toHaveValue(`${next}-12-31`);
  await expect(field(en.freeTrial)).toBeChecked();
});

test("an item is paused and resumed, marked for cancellation, cancelled and reopened", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const name = `Gym ${Date.now()}`;

  await page.goto("/en/items/new");
  await field(en.name).fill(name);
  await field(en.dueDate).fill(`${next}-03-15`);
  await button(en.save).click();

  await button(en.states.pause).click();
  await expect(button(en.states.resume)).toBeVisible();
  await page.goto(`/en/items?status=paused`);
  await page.getByRole("link", { name: new RegExp(name) }).click();
  await button(en.states.resume).click();
  await expect(field(en.outcomes.nextDate)).toHaveValue(`${next}-03-15`);
  await button(en.outcomes.confirm).click();

  await button(en.states.pending).click();
  await expect(page.getByText(en.cancelPending).first()).toBeVisible();
  await button(en.states.withdraw).click();
  await button(en.states.pending).click();
  await button(en.states.confirmCancel).click();
  await button(en.outcomes.confirm).click();

  await button(en.states.reactivate).click();
  await button(en.outcomes.confirm).click();
  await expect(page.getByText(en.errors.due_date)).toBeVisible();
  await field(en.outcomes.nextDate).fill(`${next}-06-01`);
  await button(en.outcomes.confirm).click();
  await expect(page.getByText(`June 1, ${next}`).first()).toBeVisible();
  await expect(button(en.states.pause)).toBeVisible();
});

test("a reminder set is made in Settings, chosen for a new item and deleted", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "items"));
  const next = new Date().getFullYear() + 1;
  const field = (label: string) => page.getByLabel(label, { exact: true });
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  const sets = settings.sets;
  const name = `Far ahead ${Date.now()}`;

  await page.goto("/en/settings");
  const add = page.locator("details", { hasText: sets.add });
  await add.locator("summary").click();
  await add.getByLabel(sets.name, { exact: true }).fill(name);
  await add.getByRole("button", { name: sets.save, exact: true }).click();
  await expect(page.getByText(sets.errors.days)).toBeVisible();
  await add.getByLabel(sets.daysBefore, { exact: true }).fill("45, 2");
  await add.getByRole("button", { name: sets.save, exact: true }).click();
  await expect(page.locator("summary", { hasText: name })).toBeVisible();

  await page.goto("/en/items/new");
  await field(en.name).fill("Licence");
  await field(en.dueDate).fill(`${next}-09-10`);
  await page.getByRole("combobox", { name: en.useSet, exact: true }).selectOption({ label: name });
  await expect(page.getByRole("checkbox", { name: /^45 days/ })).toBeChecked();
  await expect(page.getByRole("checkbox", { name: /^2 days/ })).toBeChecked();
  await button(en.save).click();
  await expect(page.getByText(`Jul 27, ${next}, 09:00`)).toBeVisible();

  await page.goto("/en/settings");
  const saved = page.locator("details", { hasText: name }).first();
  await saved.locator("summary").click();
  await saved.getByRole("button", { name: sets.delete, exact: true }).click();
  await expect(page.locator("summary", { hasText: name })).toHaveCount(0);
});
