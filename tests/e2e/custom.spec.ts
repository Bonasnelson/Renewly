import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import calendar from "../../messages/en/calendar.json" with { type: "json" };
import dashboard from "../../messages/en/dashboard.json" with { type: "json" };
import messages from "../../messages/en/import.json" with { type: "json" };
import items from "../../messages/en/items.json" with { type: "json" };
import settings from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("own categories and fields are used on an item, and deleted", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "cards"));
  const words = settings.custom;
  const stamp = Date.now();
  const [category, plate, distance] = [`Cottage ${stamp}`, `Plate ${stamp}`, `Distance ${stamp}`];

  await page.goto("/en/settings/categories");
  await page.locator("summary", { hasText: words.addCategory }).click();
  const newCategory = page.locator("details", { has: page.locator("summary", { hasText: words.addCategory }) });
  await newCategory.getByLabel(words.name).fill(category);
  await newCategory.getByRole("button", { name: words.save }).click();
  await expect(page.locator("summary", { hasText: category })).toBeVisible();

  const newField = page.locator("details", { has: page.locator("summary", { hasText: words.addField }) });
  await page.locator("summary", { hasText: words.addField }).click();
  await newField.getByLabel(words.name).fill(plate);
  await newField.getByRole("button", { name: words.save }).click();
  await expect(page.locator("summary", { hasText: plate })).toBeVisible();
  await newField.getByLabel(words.name).fill(distance);
  await newField.getByRole("combobox", { name: words.type }).selectOption("number");
  await newField.getByRole("button", { name: words.save }).click();
  await expect(page.locator("summary", { hasText: distance })).toBeVisible();
  await clean(page);

  const name = `Cabin ${stamp}`;
  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill(name);
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${new Date().getFullYear() + 1}-04-02`);
  await page.locator("summary", { hasText: items.more.title }).click();
  await page.getByLabel(items.more.provider).fill("Made Up Mutual");
  await page.getByLabel(items.more.cancelUrl).fill("https://example.com/stop");
  await page.getByRole("combobox", { name: items.more.ownCategory }).selectOption({ label: category });
  await page.getByRole("combobox", { name: items.more.risk }).selectOption("high");
  await page.getByLabel(plate).fill("ABC 123");
  await page.getByLabel(distance).fill("a lot");
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByText(items.errors.fields)).toBeVisible();
  await expect(page.getByLabel(plate)).toHaveValue("ABC 123");
  await page.getByLabel(distance).fill("12,5");
  await page.getByRole("button", { name: items.save, exact: true }).click();

  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  const main = page.getByRole("main");
  for (const text of [category, "Made Up Mutual", "ABC 123", "12.5", items.risk.chosen]) await expect(main).toContainText(text);
  await expect(page.getByRole("link", { name: items.more.openCancel })).toHaveAttribute("href", "https://example.com/stop");
  await clean(page);
  const panel = page.url();

  await page.goto("/en/settings/categories");
  await page.locator("summary", { hasText: plate }).click();
  const saved = page.locator("details", { has: page.locator("summary", { hasText: plate }) });
  await saved.getByRole("button", { name: words.delete }).click();
  await expect(page.getByRole("dialog")).toContainText(words.deleteFieldBody);
  await page.getByRole("dialog").getByRole("button", { name: words.delete }).click();
  await expect(page.locator("summary", { hasText: plate })).toHaveCount(0);
  await page.goto(panel);
  await expect(main).not.toContainText("ABC 123");
});

test("dashboard cards are chosen and put back", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "cards"));
  const words = dashboard.cards;
  const name = `Boat ${Date.now()}`;

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill(name);
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${new Date().getFullYear() + 1}-05-02`);
  await page.getByRole("button", { name: items.save, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();

  await page.goto("/en/dashboard");
  const readiness = page.getByRole("heading", { name: dashboard.readiness.title });
  await expect(readiness).toBeVisible();
  await expect(page.getByRole("heading", { name: dashboard.sameDay.title })).toBeVisible();
  await page.locator("summary", { hasText: words.choose }).click();
  await page.getByRole("checkbox", { name: words.readiness }).uncheck();
  await page.getByRole("button", { name: words.save }).click();
  await expect(readiness).toHaveCount(0);
  await clean(page);

  await page.locator("summary", { hasText: words.choose }).click();
  await page.getByRole("button", { name: words.reset }).click();
  await expect(readiness).toBeVisible();
});

test("a calendar file is checked, then its coming entries are added", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "cards"));
  const name = `Licence ${Date.now()}`;
  const event = (summary: string, date: string) => ["BEGIN:VEVENT", `SUMMARY:${summary}`, `DTSTART;VALUE=DATE:${date}`, "END:VEVENT"];
  const file = ["BEGIN:VCALENDAR", ...event(name, `${new Date().getFullYear() + 1}0601`), ...event("x".repeat(121), `${new Date().getFullYear() + 1}0602`), ...event("Long ago", "20200101"), "END:VCALENDAR"].join("\r\n");

  await page.goto("/en/items/import");
  await page.getByLabel(messages.file).setInputFiles({ name: "dates.ics", mimeType: "text/calendar", buffer: Buffer.from(file) });
  await page.getByRole("button", { name: messages.check }).click();
  await expect(page.getByRole("heading", { name: "1 row is ready" })).toBeVisible();
  await expect(page.getByText("1 entry whose date has passed is left out.")).toBeVisible();
  await expect(page.getByText(`${"x".repeat(121)}: ${messages.reasons.name}`)).toBeVisible();
  await clean(page);
  await page.getByRole("button", { name: "Save 1 item" }).click();
  await expect(page.getByRole("status")).toHaveText("1 item added.");
});

test("a ready list adds the ticked dates, and the timeline shows them", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "cards"));
  const words = items.templates;
  const soon = new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10);
  const dateFor = (name: string) => page.getByLabel(words.date.replace("{name}", name));

  await page.goto("/en/items");
  await page.getByRole("link", { name: words.open }).click();
  const car = page.getByRole("form", { name: words.events.car });
  const add = car.getByRole("button", { name: words.add });
  await add.click();
  await expect(car.getByRole("alert")).toHaveText(words.none);

  // Typing a date ticks its row; a ticked row without a date stops the whole list.
  await dateFor(words.names.carInsurance).fill(soon);
  await expect(car.getByRole("checkbox", { name: words.names.carInsurance })).toBeChecked();
  const licence = car.getByRole("checkbox", { name: words.names.driversLicence });
  await licence.check();
  await add.click();
  await expect(car.getByRole("alert")).toHaveText(words.wrongDate);
  await expect(dateFor(words.names.carInsurance)).toHaveValue(soon);
  await clean(page);
  await licence.uncheck();
  await add.click();
  await expect(page.getByRole("status")).toHaveText("1 item added.");

  await page.goto("/en/calendar");
  await page.getByRole("link", { name: calendar.timeline.open }).click();
  await expect(page.getByRole("heading", { level: 1, name: calendar.timeline.title })).toBeVisible();
  await expect(page.getByRole("link", { name: words.names.carInsurance }).first()).toBeVisible();
  await clean(page);
});
