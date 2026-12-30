import { expect } from "@playwright/test";
import { signIn, test, testUser } from "./helpers";

// DESIGN.md, Layout: a sidebar; below 700px a bottom bar with Add in the middle, and
// Notifications and Settings at the top right.
test("the menu has the places DESIGN.md gives it", async ({ page, context }, info) => {
  await signIn(context, await testUser(info, "screens"));
  await page.goto("/en/items");
  const main = page.getByRole("navigation", { name: "Main" });

  if (info.project.name === "desktop") {
    await expect(main.getByRole("link")).toHaveText([
      "Dashboard", "Items", "Calendar", "Analytics", "Add item", /^Notifications/, "Settings",
    ]);
  } else {
    await expect(main.getByRole("link")).toHaveText(["Dashboard", "Items", "Add", "Calendar", "Analytics"]);
    const top = page.getByRole("banner").getByRole("link");
    await expect(top).toHaveCount(2);
    for (const [link, name] of [[top.first(), /^Notifications/], [top.last(), "Settings"]] as const) {
      await expect(link).toHaveAccessibleName(name);
      const box = (await link.boundingBox())!;
      expect(Math.min(box.width, box.height), "target size").toBeGreaterThanOrEqual(44);
      expect(box.x, "on the right").toBeGreaterThan(390 / 2);
    }
  }

  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page).toHaveURL("/en/settings");
  await expect(page.getByRole("link", { name: "Settings" })).toHaveAttribute("aria-current", "page");
  await main.getByRole("link", { name: "Dashboard" }).click();
  await expect(page).toHaveURL("/en/dashboard");
});
