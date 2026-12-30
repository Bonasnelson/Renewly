import { expect } from "@playwright/test";
import en from "../../messages/en/import.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

test("a file is checked, then the chosen rows are saved", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "import"));
  const name = `Imported ${Date.now()}`;
  const file = (text: string) => ({ name: "items.csv", mimeType: "text/csv", buffer: Buffer.from(text) });
  const check = page.getByRole("button", { name: en.check });

  await page.goto("/en/items");
  await page.getByRole("link", { name: en.open }).click();
  await check.click();
  await expect(page.getByText(en.errors.choose)).toBeVisible();

  await page.getByLabel(en.file).setInputFiles(file("title,when\nCar,2030-01-01\n"));
  await check.click();
  await expect(page.getByText(en.errors.columns)).toBeVisible();

  await page.getByLabel(en.file).setInputFiles(
    file(`name,category,due_date,cost\n${name},insurance,2030-03-01,980.50\nBoat,boats,2030-01-01,\n${name},insurance,2030-03-01,1\n`),
  );
  await check.click();
  await expect(page.getByRole("heading", { name: "1 row is ready" })).toBeVisible();
  await expect(page.getByText(`Line 3: ${en.reasons.category}`)).toBeVisible();
  // A row that looks like another is left out until it is ticked.
  const duplicate = page.getByRole("checkbox", { name: new RegExp(`^Line 4: ${name}`) });
  await expect(duplicate).not.toBeChecked();
  await duplicate.check();
  await expect(page.getByRole("button", { name: "Save 2 items" })).toBeVisible();
  await duplicate.uncheck();
  await page.screenshot({ path: `.tmp/shots/import-${info.project.name}.png`, fullPage: true });

  await page.getByRole("button", { name: "Save 1 item" }).click();
  await expect(page.getByRole("status").filter({ hasText: "1 item added." })).toBeFocused();
  await page.getByRole("link", { name: en.seeItems }).click();
  await expect(page.getByRole("link", { name }).first()).toBeVisible();
});
