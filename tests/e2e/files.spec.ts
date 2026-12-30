import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect } from "@playwright/test";
import bulk from "../../messages/en/bulk.json" with { type: "json" };
import en from "../../messages/en/items.json" with { type: "json" };
import settings from "../../messages/en/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

const t = en.files;
const pdf = (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7 made up") });

test("a file is attached, downloaded and deleted, and goes with its item or account", async ({ page, context }, info) => {
  test.slow();
  await signIn(context, await testUser(info, "files"));
  const next = new Date().getFullYear() + 1;
  const name = `Warranty ${Date.now()}`;

  const addItem = async (title: string) => {
    await page.goto("/en/items/new");
    await page.getByLabel(en.name, { exact: true }).fill(title);
    await page.getByLabel(en.dueDate, { exact: true }).fill(`${next}-03-15`);
    await page.getByRole("button", { name: en.save }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
  };
  const choose = page.getByLabel(t.choose);
  const attach = page.getByRole("button", { name: t.attach });
  const download = (file: string) => page.getByRole("link", { name: t.downloadName.replace("{name}", file) });

  await addItem(name);
  await expect(page.getByText(t.none)).toBeVisible();
  await expect(page.getByText(t.warnings)).toBeVisible();

  await attach.click();
  await expect(page.getByText(t.problems.none)).toBeVisible();
  // A page renamed to look like a PDF is refused by its first bytes.
  await choose.setInputFiles({ name: "page.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html></html>") });
  await attach.click();
  await expect(page.getByText(t.problems.type)).toBeVisible();
  await choose.setInputFiles({ ...pdf("large.pdf"), buffer: Buffer.alloc(4 * 1024 * 1024 + 1, "%PDF-") });
  await attach.click();
  await expect(page.getByText(t.problems["too-large"])).toBeVisible();

  await choose.setInputFiles(pdf("Receipt é 1.pdf"));
  await attach.click();
  await expect(download("Receipt é 1.pdf")).toBeVisible();
  await expect(page.getByText(t.used.replace("{used}", "1").replace("{limit}", "10"))).toBeVisible();
  const [saved] = await Promise.all([page.waitForEvent("download"), download("Receipt é 1.pdf").click()]);
  expect(saved.suggestedFilename()).toBe("Receipt é 1.pdf");
  expect((await readFile(await saved.path())).toString()).toBe("%PDF-1.7 made up");

  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.screenshot({ fullPage: true, path: info.outputPath("item-with-a-file.png") });

  await page.getByRole("button", { name: t.deleteName.replace("{name}", "Receipt é 1.pdf") }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText(t.deleteBody);
  await dialog.getByRole("button", { name: t.delete }).click();
  await expect(page.getByText(t.none)).toBeVisible();

  // Deleting the item takes its file with it, and says so first.
  await choose.setInputFiles(pdf("manual.pdf"));
  await attach.click();
  await expect(download("manual.pdf")).toBeVisible();
  const address = await download("manual.pdf").getAttribute("href");
  // The stored file itself, not only its row: the signed link needs no row.
  const stored = async (from: string) => (await page.request.get(from, { maxRedirects: 0 })).headers().location;
  const status = async (link: string) => (await page.request.get(link)).status();
  // Storage says a file is gone in the body; its HTTP status is 400, not 404.
  const reason = async (link: string) => (await (await page.request.get(link)).json()).statusCode;
  const manual = await stored(address!);
  expect(await status(manual)).toBe(200);
  await page.getByRole("button", { name: en.delete, exact: true }).click();
  await expect(dialog).toContainText(en.deleteBody);
  await dialog.getByRole("button", { name: en.delete }).click();
  await expect(page).toHaveURL(/\/en\/items$/);
  expect((await page.request.get(address!)).status()).toBe(404);
  expect(await reason(manual)).toBe("404");

  // So does deleting several at once.
  await addItem(`${name} second`);
  await choose.setInputFiles(pdf("second.pdf"));
  await attach.click();
  await expect(download("second.pdf")).toBeVisible();
  const second = await stored((await download("second.pdf").getAttribute("href"))!);
  await page.goto("/en/items");
  await page.getByLabel(bulk.select.replace("{name}", `${name} second`)).check();
  await page.getByLabel(bulk.action).selectOption("delete");
  await page.getByRole("button", { name: bulk.apply }).click();
  await expect(dialog).toContainText(bulk.deleteBody);
  await dialog.getByRole("button", { name: bulk.actions.delete }).click();
  await expect(page.getByRole("link", { name: new RegExp(`${name} second`) })).toHaveCount(0);
  expect(await reason(second)).toBe("404");

  // And deleting the account.
  await addItem(`${name} third`);
  await choose.setInputFiles(pdf("third.pdf"));
  await attach.click();
  await expect(download("third.pdf")).toBeVisible();
  await page.goto("/en/settings");
  await page.getByRole("button", { name: settings.leave.open }).click();
  await dialog.getByLabel(settings.leave.type.replace("{word}", settings.leave.word)).fill("delete");
  await dialog.getByRole("button", { name: settings.leave.open }).click();
  await expect(page).toHaveURL(/\/en\?account=deleted$/);
});
