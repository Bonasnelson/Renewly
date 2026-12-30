import { expect } from "@playwright/test";
import en from "../../messages/en/calendar.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a reminder moves by drag and by date, and the due date stays", async ({ page, context }, info) => {
  const phone = info.project.name === "phone";
  await signIn(context, await testUser(info, "calendar"));
  // Counts the slides of a moved reminder: they are too short to be caught on the screen.
  await page.addInitScript(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      if (this.matches("[data-slide]")) document.body.dataset.slides = `${Number(document.body.dataset.slides ?? 0) + 1}`;
      return animate.apply(this, args);
    };
  });
  const slides = () => page.evaluate(() => Number(document.body.dataset.slides ?? 0));
  // The month after next is always ahead, whatever the day the test runs.
  const now = new Date();
  const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 2, 1)).toISOString().slice(0, 7);
  const name = `Calendar ${Date.now()}`;

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill(name);
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${month}-20`);
  await page.getByRole("button", { name: items.save }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/calendar");
  // A phone opens on the agenda, a wide screen on the month.
  const view = page.getByRole("button", { name: phone ? en.views.listMonth : en.views.dayGridMonth, exact: true });
  await expect(view).toHaveAttribute("aria-pressed", "true");
  const next = page.getByRole("button", { name: en.next, exact: true });
  await next.click();
  await next.click();

  const entry = (kind: string) => page.getByText(`${kind}: ${name}`);
  const reminder = entry(en.kinds.reminder).first();
  await expect(entry(en.kinds.due)).toHaveCount(1);
  await expect(reminder).toBeVisible();
  await page.screenshot({ path: `.tmp/shots/calendar-${info.project.name}.png`, fullPage: true });

  const dialog = page.getByRole("dialog");
  const day = (date: string) => page.locator(`[data-date="${month}-${date}"]`);
  const moved = page.getByRole("status").getByText(/Reminder moved to/);

  if (!phone) {
    const drag = () => reminder.dragTo(day("05"));
    // A save that fails puts the reminder back.
    await page.route("**/en/calendar", (route) => (route.request().method() === "POST" ? route.abort() : route.fallback()));
    await drag();
    await expect(page.getByRole("status")).toContainText(en.problems.failed);
    await expect(day("05").getByText(name)).toHaveCount(0);
    await expect.poll(slides).toBe(1);
    await page.unroute("**/en/calendar");

    await drag();
    await expect(moved).toBeVisible();
    await expect(day("05").getByText(name)).toHaveCount(1);
    await expect(day("20").getByText(name)).toHaveCount(1);
    // Dragged there by hand: nothing to replay.
    expect(await slides()).toBe(1);
  }
  const before = await slides();

  await reminder.click();
  await dialog.getByLabel(en.newDate).fill(`${month}-16`);
  await dialog.getByRole("button", { name: en.move, exact: true }).click();
  await expect(moved).toBeVisible();
  // The message can show a moment before the calendar has redrawn: open until it has.
  // Past the reminder on the 13th, so that it changes row in the agenda too.
  const second = entry(en.kinds.reminder).nth(1);
  await expect(async () => {
    await second.click();
    try {
      await expect(dialog.getByLabel(en.newDate)).toHaveValue(`${month}-16`, { timeout: 500 });
    } finally {
      await dialog.getByRole("button", { name: en.back }).click();
    }
  }).toPass();
  await expect.poll(slides).toBe(before + 1);
  await page.screenshot({ path: `.tmp/shots/calendar-moved-${info.project.name}.png`, fullPage: true });

  // Undo puts it back where it was. With reduced motion it appears there, without a slide.
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.getByRole("button", { name: en.undo }).click();
  await expect(page.getByRole("button", { name: en.undo })).toHaveCount(0);
  await expect(moved).toBeVisible();
  expect(await slides()).toBe(before + 1);

  // The due date never moved.
  // The day view names everything on one day.
  await page.getByRole("button", { name: en.views.listDay, exact: true }).click();
  await expect(page.getByRole("button", { name: en.views.listDay, exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: `.tmp/shots/calendar-day-${info.project.name}.png`, fullPage: true });
  await view.click();

  await entry(en.kinds.due).click();
  await expect(dialog).toContainText(`20, ${month.slice(0, 4)}`);
  await dialog.getByRole("link", { name: en.openItem }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
});
