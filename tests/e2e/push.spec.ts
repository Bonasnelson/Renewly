import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";
import items from "../../messages/en/items.json" with { type: "json" };
import en from "../../messages/en/settings.json" with { type: "json" };
import fr from "../../messages/fr/settings.json" with { type: "json" };
import { signIn, test, testUser } from "./helpers";

/** A test browser has no push service: the subscription is made here and kept between pages. */
const stubPush = (page: Page) =>
  page.addInitScript(() => {
    const made = () => {
      const endpoint = localStorage.getItem("push-endpoint");
      if (!endpoint) return null;
      return {
        endpoint,
        unsubscribe: async () => (localStorage.removeItem("push-endpoint"), true),
        toJSON: () => ({ endpoint, keys: { p256dh: "p".repeat(87), auth: "a".repeat(22) } }),
      } as unknown as PushSubscription;
    };
    PushManager.prototype.getSubscription = async () => made();
    PushManager.prototype.subscribe = async () => {
      localStorage.setItem("push-endpoint", `https://fcm.googleapis.com/fcm/send/${crypto.randomUUID()}`);
      return made()!;
    };
    Notification.requestPermission = async () => "granted";
    Object.defineProperty(Notification, "permission", { get: () => "default" });
  });

const clean = async (page: Page) => expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);

test("push is offered after a saved reminder, tested, listed, removed, and left at sign-out", async ({ page, context }, info) => {
  test.slow();
  await stubPush(page);
  const user = await testUser(info, "push");
  await signIn(context, user);
  const push = en.push;
  const offer = page.getByText(push.offer);
  const turnOn = page.getByRole("button", { name: push.turnOn });
  const dialog = page.getByRole("dialog");

  await page.goto("/en/items/new");
  await page.getByLabel(items.name, { exact: true }).fill("Made-up passport");
  await page.getByLabel(items.dueDate, { exact: true }).fill(`${new Date().getFullYear() + 1}-03-15`);
  await page.getByRole("button", { name: items.save }).click();
  await expect(offer).toBeVisible();
  const panel = page.url();

  await turnOn.click();
  await dialog.getByLabel(push.showNames).check();
  await clean(page);
  await dialog.getByRole("button", { name: push.confirm }).click();
  await expect(dialog.getByRole("heading", { name: push.arrivedTitle })).toBeVisible();
  await dialog.getByRole("button", { name: push.notArrived }).click();
  await dialog.getByRole("button", { name: push.again }).click();
  await expect(dialog.getByRole("status")).toHaveText(push.testSent);
  await dialog.getByRole("button", { name: push.close }).click();
  await expect(offer).toHaveCount(0);

  await page.goto("/en/settings");
  const device = page.getByRole("listitem").filter({ hasText: push.thisDevice });
  await expect(device).toContainText(push.namesShown);
  await expect(turnOn).toHaveCount(0);
  await clean(page);
  await device.getByRole("button", { name: new RegExp(`^${push.remove} `) }).click();
  await expect(page.getByText(push.none)).toBeVisible();

  // Turned on again, then signed out: the device is gone.
  await turnOn.click();
  await dialog.getByRole("button", { name: push.confirm }).click();
  await dialog.getByRole("button", { name: push.arrived }).click();
  await expect(device).toContainText(push.namesHidden);
  await page.getByRole("button", { name: en.signOut, exact: true }).click();
  await expect(page).toHaveURL("/en");
  await signIn(context, user);
  await page.goto("/en/settings");
  await expect(page.getByText(push.none)).toBeVisible();

  // "Not now" is remembered.
  await page.goto(panel);
  await page.getByRole("button", { name: push.notNow }).click();
  await expect(offer).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Made-up passport" })).toBeVisible();
  await expect(offer).toHaveCount(0);
});

test("an iPhone browser is told to install first", async ({ page, context }, info) => {
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)" }),
  );
  await signIn(context, await testUser(info, "push"));
  await page.goto("/fr/settings");
  await page.getByRole("button", { name: fr.push.turnOn }).click();
  await expect(page.getByRole("dialog").getByRole("listitem")).toHaveText([fr.push.ios1, fr.push.ios2, fr.push.ios3, fr.push.ios4]);
  await clean(page);
});
