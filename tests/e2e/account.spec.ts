import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import en from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("the data downloads as JSON and CSV, only when signed in", async ({ page, context, request }, info) => {
  await signIn(context, await testUser(info, "account"));
  await page.goto("/en/settings");
  await clean(page);

  const download = async (name: string) => {
    const [file] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name }).click()]);
    return { name: file.suggestedFilename(), text: await readFile(await file.path(), "utf8") };
  };
  const json = await download(en.data.json);
  expect(json.name).toBe("renewly-data.json");
  expect(JSON.parse(json.text)).toMatchObject({ items: [], occurrences: [] });
  const items = await download(en.data.items);
  expect(items.name).toBe("renewly-items.csv");
  expect(items.text).toContain("name,category,due_date,");
  expect((await download(en.data.dates)).name).toBe("renewly-dates.csv");

  // The request fixture has no session.
  const refused = await request.get("/en/settings/export/renewly.json", { maxRedirects: 0 });
  expect(refused.status()).toBe(302);
  expect((await request.get("/en/settings/export/other.csv")).status()).toBe(404);
});
