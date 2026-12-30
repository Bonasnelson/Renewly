import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import common from "../../messages/fr/common.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

// Every screen, in both languages. A new screen joins the list.
const open = ["/en", "/fr", "/en?signin=listed", "/en/privacy", "/fr/privacy", "/en/no-such-page", "/fr/no-such-page"];
const closed = ["/en/items", "/fr/items", "/en/items/new", "/fr/items/new", "/en/calendar", "/fr/calendar", "/en/settings", "/fr/settings", "/en/notifications", "/fr/notifications", "/en/dashboard", "/fr/dashboard", "/en/analytics", "/fr/analytics", "/en/onboarding", "/fr/onboarding", "/en/calendar/timeline", "/fr/calendar/timeline", "/en/items/import", "/fr/items/import", "/en/items/templates", "/fr/items/templates", "/en/settings/rules", "/fr/settings/rules", "/en/settings/categories", "/fr/settings/categories"];

async function visit(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  // The calendar draws in the browser, after the heading.
  if (path.endsWith("/calendar")) await expect(page.locator("main select")).toBeVisible();
  // The push button comes once the browser has said whether it is already subscribed.
  if (path.endsWith("/settings")) await expect(page.getByRole("button", { name: /^(Turn on for this device|Activer sur cet appareil)$/ })).toBeVisible();
  if (/^\/(en|fr)(\?|$)/.test(path)) await expect(page.getByRole("button", { name: "Google" })).toBeVisible();
}

/** Automatic accessibility check in both themes, and no sideways scrolling. */
async function check(page: Page, path: string) {
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await visit(page, path);
    const { violations } = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect
      .soft(
        violations.map((v) => `${v.id}: ${v.nodes.map((node) => node.target.join(" ")).join(", ")}`),
        `${path} ${colorScheme}`,
      )
      .toEqual([]);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect.soft(overflow, `${path} ${colorScheme} overflow`).toBeLessThanOrEqual(0);
  }
}

/** Tab reaches every control, and each one shows where the focus is. */
async function checkKeyboard(page: Page, path: string) {
  await visit(page, path);
  const controls = page.locator("a[href]:visible, button:enabled:visible, select:visible, input:visible, summary:visible");
  const count = await controls.count();
  // Named before tabbing, so that a failure says which control was missed.
  const names = await controls.evaluateAll((all) =>
    all.map((control, i) => {
      control.setAttribute("data-control", String(i));
      const label = control.getAttribute("aria-label") ?? control.getAttribute("name") ?? control.textContent?.trim();
      return `${control.tagName.toLowerCase()} ${label?.slice(0, 40)}`;
    }),
  );
  const reached = new Set<string>();
  // A date or time field takes a press for each of its parts and one for its picker button.
  const inside = 3 * (await page.locator("input[type=date]:visible, input[type=time]:visible").count());
  for (let press = 0; press < count + inside + 3; press++) {
    await page.keyboard.press("Tab");
    const focused = await page.evaluate(() => {
      const element = document.activeElement;
      const id = element?.getAttribute("data-control");
      return id == null ? null : { id, outline: getComputedStyle(element!).outlineStyle };
    });
    if (!focused) continue;
    reached.add(focused.id);
    expect.soft(focused.outline, `${path} control ${focused.id} focus outline`).not.toBe("none");
  }
  const missed = names.filter((_, i) => !reached.has(String(i)));
  expect.soft(reached.size, `${path} controls reached by Tab, missed: ${missed.join(" | ")}`).toBe(count);
}

test("public screens: accessibility and width", async ({ page }) => {
  test.slow(); // Seven pages in two themes, and the landing page is long.
  for (const path of open) await check(page, path);
});

test("public screens: keyboard", async ({ page }) => {
  test.slow(); // The landing page is long and animated.
  for (const path of open) await checkKeyboard(page, path);
});

test("signed-in screens: accessibility, width and keyboard", async ({ page, context }, info) => {
  test.setTimeout(300_000); // Many screens, each in two themes.
  await signIn(context, await testUser(info, "screens"));
  for (const path of closed) {
    await check(page, path);
    await checkKeyboard(page, path);
  }
  // One item, so its own screens and a filled list are checked too.
  await page.goto("/en/items/new");
  await page.getByLabel("Name", { exact: true }).fill("Screen check lease");
  await page.getByLabel("Due date", { exact: true }).fill(`${new Date().getFullYear() + 1}-03-15`);
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page).toHaveURL(/\/en\/items\/[0-9a-f-]{36}$/);
  const item = new URL(page.url()).pathname;
  for (const path of ["/en/items", item, `${item}/edit`, item.replace("/en/", "/fr/"), "/en/dashboard", "/fr/dashboard?list=active", "/en/analytics", "/fr/analytics", "/en/analytics/reports", "/fr/analytics/reports?report=spending", "/en/settings/activity", "/en/analytics/savings", "/fr/analytics/savings"]) {
    await check(page, path);
    await checkKeyboard(page, path);
  }
});

test("an unknown address says so, in the reader's language", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "fail"));
  await page.goto("/fr/no-such-page");
  await expect(page.getByRole("heading", { level: 1, name: common.missing.title })).toBeVisible();
  await expect(page.getByRole("link", { name: common.missing.home })).toHaveAttribute("href", "/fr");
});

test("very large amounts and long names stay inside their boxes", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "wide"));
  const name = "Home and liability insurance for the apartment on Sainte-Catherine Street West, number 1204";
  await page.goto("/en/items/new");
  await page.getByLabel("Name", { exact: true }).fill(name);
  await page.getByLabel("Due date", { exact: true }).fill(new Date(Date.now() + 40 * 86_400_000).toISOString().slice(0, 10));
  await page.locator('select[name="repeat"]').selectOption("year");
  await page.locator('input[name="cost"]').fill("999999999.99");
  await page.getByRole("button", { name: "Save item" }).click();
  await expect(page).toHaveURL(/\/en\/items\/[0-9a-f-]{36}$/);
  for (const path of ["/en/dashboard", "/fr/dashboard", "/en/analytics", "/fr/analytics"]) {
    await visit(page, path);
    // Text wider than its box or its cell lands on the figure beside it (1 px: screen reader text).
    const spilled = await page.locator("main li .tabular-nums").evaluateAll((all) =>
      (all as HTMLElement[])
        .filter((e) => (e.clientWidth > 1 && e.scrollWidth > e.clientWidth) || e.offsetWidth > e.closest("li")!.clientWidth)
        .map((e) => e.textContent),
    );
    expect.soft(spilled, path).toEqual([]);
  }
  await page.goto("/en/items");
  const shown = page.getByText(name).filter({ visible: true }).first();
  await expect(shown).toBeVisible();
  const box = await shown.boundingBox();
  expect(box!.width, "room left for the name").toBeGreaterThanOrEqual(96);
});

test("installs with its name and icons", async ({ page, request }) => {
  await visit(page, "/en");
  const href = await page.locator('link[rel="manifest"]').first().getAttribute("href");
  const manifest = await (await request.get(href!)).json();
  expect(manifest.name).toBe("Renewly");
  expect(manifest.icons.map((icon: { sizes: string }) => icon.sizes)).toEqual(
    expect.arrayContaining(["192x192", "512x512"]),
  );
  const apple = await page.locator('link[rel="apple-touch-icon"]').first().getAttribute("href");
  for (const src of [...manifest.icons.map((icon: { src: string }) => icon.src), apple!]) {
    const icon = await request.get(src);
    expect(icon.status(), src).toBe(200);
    expect(icon.headers()["content-type"], src).toContain("image/png");
  }
});
