import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type BrowserContext, type Page } from "@playwright/test";
import en from "../../messages/en/settings.json" with { type: "json" };
import fr from "../../messages/fr/settings.json" with { type: "json" };
import signInText from "../../messages/en/sign-in.json" with { type: "json" };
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

/**
 * Lets the hour of a session pass: the app then has to renew it. A real project trusts the access
 * token until it expires, so an ended session shows no sooner than that.
 */
async function expireSession(context: BrowserContext) {
  const parts = (await context.cookies())
    .filter(({ name }) => /-auth-token(\.\d+)?$/.test(name))
    .sort((a, b) => a.name.localeCompare(b.name));
  const value = parts.map((part) => part.value).join("").replace(/^base64-/, "");
  const session = JSON.parse(Buffer.from(value, "base64url").toString());
  // Ten digits like the time it replaces, so the cookie keeps its length and its parts.
  session.expires_at = 1_000_000_000;
  let rest = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
  await context.addCookies(
    parts.map((part) => {
      const piece = rest.slice(0, part.value.length);
      rest = rest.slice(part.value.length);
      return { ...part, value: piece };
    }),
  );
}

test("signing out everywhere ends the other device's session too", async ({ page, context, browser }, info) => {
  const email = await testUser(info, "everywhere");
  await signIn(context, email);
  const other = await browser.newContext();
  await signIn(other, email);
  const otherPage = await other.newPage();
  await otherPage.goto("/en/settings");
  await expect(otherPage.getByRole("heading", { name: en.title, level: 1 })).toBeVisible();

  await page.goto("/en/settings");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: en.everywhere.open }).click();
  await clean(page);
  await dialog.getByRole("button", { name: en.everywhere.back }).click();
  await expect(dialog).toBeHidden();
  await page.getByRole("button", { name: en.everywhere.open }).click();
  await dialog.getByRole("button", { name: en.everywhere.open }).click();
  await expect(page).toHaveURL(/\/en$/);

  await expireSession(other);
  await otherPage.reload();
  // Signed out: back on the front page, which keeps where to return to.
  await expect(otherPage).toHaveURL(/\/en\?next=%2Fen%2Fsettings$/);
  await other.close();
});

test("the account is deleted only after the word is typed", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "leave"));
  await page.goto("/en/settings");
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: en.leave.open });
  await page.getByRole("button", { name: en.leave.open }).click();
  await clean(page);

  await confirm.click();
  await expect(dialog.getByRole("alert")).toHaveText(en.leave.wrong.replace("{word}", en.leave.word));
  await expect(page).toHaveURL(/\/en\/settings$/);

  const [file] = await Promise.all([page.waitForEvent("download"), dialog.getByRole("link", { name: en.leave.export }).click()]);
  expect(file.suggestedFilename()).toBe("renewly-data.json");

  await dialog.getByLabel(en.leave.type.replace("{word}", en.leave.word)).fill("delete");
  await confirm.click();
  await expect(page).toHaveURL(/\/en\?account=deleted$/);
  await expect(page.getByText(signInText.deleted)).toBeVisible();
  await page.goto("/en/settings");
  await expect(page).toHaveURL(/\/en\?next=%2Fen%2Fsettings$/);
});

test("onboarding saves the choices and ends on the first item, or is skipped", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "onboarding"));
  await page.goto("/en/onboarding");
  await clean(page);
  await page.getByRole("button", { name: en.onboarding.skip }).click();
  await expect(page).toHaveURL("/en/dashboard");

  await page.goto("/en/onboarding");
  await page.getByLabel(en.currency).selectOption("USD");
  await page.getByLabel(en.language).selectOption("fr");
  await page.getByRole("button", { name: en.onboarding.next }).click();
  await expect(page).toHaveURL("/fr/items/new");
  await page.goto("/fr/settings");
  await expect(page.getByLabel(fr.currency)).toHaveValue("USD");
});
