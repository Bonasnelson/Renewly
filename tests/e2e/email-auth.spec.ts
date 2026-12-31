import { expect, type Page, type TestInfo } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import en from "../../messages/en/auth.json" with { type: "json" };
import landing from "../../messages/en/sign-in.json" with { type: "json" };
import fr from "../../messages/fr/auth.json" with { type: "json" };
import { fake, secretKey, supabaseUrl } from "./env";
import { clean, signIn, test as base } from "./helpers";

// The bot check's script, stood in for: its first answer is refused, the one after a reset passes.
const test = base.extend({
  context: async ({ context }, run) => {
    await context.route("https://challenges.cloudflare.com/**", (route) =>
      route.fulfill({
        contentType: "text/javascript",
        body: `window.turnstile = {
          render(box) {
            box.innerHTML = '<input type="hidden" name="cf-turnstile-response" value="made-up-good-answer">';
            return "one";
          },
          reset() { document.querySelector("[name=cf-turnstile-response]").value = "made-up-good-answer"; },
          remove() {},
        };`,
      }),
    );
    await run(context);
  },
});

const password = "made-up-test-password";

async function makeUser(info: TestInfo, purpose: string) {
  const email = `e2e-${info.project.name}-mail-${purpose}@example.com`;
  const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error && error.code !== "email_exists") throw error;
  return email;
}

const link = (email: string) => `made-up-${Buffer.from(email).toString("base64url")}`;
const plain = (text: string) => text.replace(/<\/?\w+>/g, "");
const heading = (page: Page) => page.getByRole("heading", { level: 1 });
// Next's route announcer is also an alert, and empty.
const alert = (page: Page) => page.getByRole("main").getByRole("alert").filter({ hasText: /\S/ }); // Next announces routes in an alert outside main
const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const botCheck = (page: Page) => page.locator("[name=cf-turnstile-response]");

async function fill(page: Page, email: string, secret?: string) {
  await page.getByLabel(en.email).fill(email);
  if (secret !== undefined) await page.getByLabel(en.password, { exact: true }).fill(secret);
}

test("every screen shows in both languages, without overflow or accessibility violations", async ({ page }) => {
  test.slow(); // ten screens, each scanned
  for (const [locale, text] of [
    ["en", en],
    ["fr", fr],
  ] as const) {
    for (const [path, screen] of [
      ["sign-up", text.signUp],
      ["sign-in", text.signIn],
      ["forgot-password", text.forgot],
      ["reset-password?token_hash=made-up-token-0000", text.reset],
      ["confirm?token_hash=made-up-token-0000", text.confirm],
    ] as const) {
      await page.goto(`/${locale}/${path}`);
      await expect(heading(page)).toHaveText(plain(screen.title));
      await expect(button(page, screen.button)).toBeVisible();
      await clean(page);
      expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth), path).toBeLessThanOrEqual(0);
    }
  }
});

test("the landing page offers email, and keeps where to return", async ({ page }) => {
  await page.goto("/en?next=%2Fen%2Fsettings");
  await expect(page.getByRole("link", { name: landing.createAccount })).toHaveAttribute("href", "/en/sign-up?next=%2Fen%2Fsettings");
  await page.getByRole("link", { name: landing.withEmail }).click();
  await expect(page).toHaveURL("/en/sign-in?next=%2Fen%2Fsettings");
});

test("a refused form says what to change and keeps what was typed", async ({ page }) => {
  await page.goto("/en/sign-up");
  await fill(page, "not-an-address", "short");
  await expect(page.getByText(en.count.replace("{count}", "5"))).toBeVisible();
  await button(page, en.signUp.button).click();
  await expect(page.getByText(en.errors.email)).toBeVisible();
  await expect(page.getByText(en.errors.short)).toBeVisible();
  await expect(page.getByLabel(en.email)).toBeFocused();
  await expect(page.getByLabel(en.email)).toHaveValue("not-an-address");
  await expect(page.getByLabel(en.password, { exact: true })).toHaveValue("short");
});

test("by keyboard: the fields, the password shown on request, then the button", async ({ page }) => {
  await page.goto("/en/sign-in");
  await page.getByLabel(en.email).focus();
  await page.keyboard.press("Tab");
  const secret = page.getByLabel(en.password, { exact: true });
  await expect(secret).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(secret).toHaveAttribute("type", "text");
  await expect(button(page, en.hide)).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Tab");
  await expect(button(page, en.signIn.button)).toBeFocused();
});

test("a refused bot check starts again, and a wrong password keeps the fields", async ({ page }, info) => {
  test.skip(!fake, "the local Supabase has no bot check");
  const email = await makeUser(info, "wrong");
  await page.goto("/en/sign-in");
  await expect(botCheck(page)).toHaveCount(1);
  await botCheck(page).evaluate((input: HTMLInputElement) => (input.value = "made-up-bad-answer"));
  await fill(page, email, "not-the-password");
  await button(page, en.signIn.button).click();
  await expect(alert(page)).toHaveText(en.errors.captcha);
  await expect(botCheck(page)).toHaveValue("made-up-good-answer");
  await button(page, en.signIn.button).click();
  await expect(alert(page)).toHaveText(en.errors.wrong);
  await expect(page.getByLabel(en.email)).toHaveValue(email);
});

test("the right password signs in and returns to the asked page; signed in, the form is skipped", async ({ page, context }, info) => {
  const email = await makeUser(info, "right");
  await page.goto("/en/sign-in?next=%2Fen%2Fsettings");
  await fill(page, email, password);
  await button(page, en.signIn.button).click();
  // The first sign-in sets the account up, whatever was asked.
  await expect(page).toHaveURL("/en/onboarding");

  await context.clearCookies();
  await page.goto("/en/sign-in?next=%2Fen%2Fsettings");
  await fill(page, email, password);
  await button(page, en.signIn.button).click();
  await expect(page).toHaveURL("/en/settings");
  await page.goto("/en/sign-up");
  await expect(page).toHaveURL(/\/(en|fr)\/dashboard$/);
});

test("without a connection, a message, and nothing lost", async ({ page, context }) => {
  await page.goto("/en/forgot-password");
  await fill(page, "someone@example.com");
  await context.setOffline(true);
  await button(page, en.forgot.button).click();
  await expect(alert(page)).toHaveText(en.errors.offline);
  await expect(page.getByLabel(en.email)).toHaveValue("someone@example.com");
});

test("sign-up and reset answer the same for a known and an unknown address", async ({ page }, info) => {
  test.skip(!fake, "the local Supabase takes only listed addresses");
  test.slow(); // the server waits a few seconds before every one of these answers
  const known = await makeUser(info, "known");
  for (const email of [known, `e2e-${info.project.name}-nobody@example.com`]) {
    await page.goto("/en/sign-up");
    await fill(page, email, password);
    await button(page, en.signUp.button).click();
    await expect(heading(page)).toHaveText(plain(en.check.title));
    await expect(page.getByText(en.check.lead)).toBeVisible();
  }
  await clean(page);
  await button(page, en.again).click();
  await expect(page.getByLabel(en.email)).toHaveValue("");

  await page.goto("/en/forgot-password");
  await fill(page, "e2e-nobody@example.com");
  await button(page, en.forgot.button).click();
  await expect(page.getByText(en.sent.lead)).toBeVisible();

  await page.goto("/en/sign-up");
  await fill(page, "e2e-unlisted@example.com", password);
  await button(page, en.signUp.button).click();
  await expect(alert(page)).toHaveText(en.errors.listed);
});

test("an emailed confirmation asks for the password, signs in once, then offers a new link", async ({ page, context }, info) => {
  test.skip(!fake, "emailed links come from the stand-in server");
  const email = await makeUser(info, "confirm");
  const secret = page.getByLabel(en.password, { exact: true });
  await page.goto(`/en/confirm?token_hash=${link(email)}`);
  await expect(secret).toHaveAttribute("autocomplete", "new-password");
  await expect(page.getByText(en.confirm.why)).toBeVisible();
  await button(page, en.confirm.button).click();
  await expect(page.getByText(en.errors.short)).toBeVisible();
  // The link is still good, and the password typed at sign-up is accepted.
  await secret.fill(password);
  await button(page, en.confirm.button).click();
  await expect(page).toHaveURL(/\/en\/onboarding$/);

  await context.clearCookies();
  await page.goto(`/en/confirm?token_hash=${link(email)}`);
  await secret.fill(password);
  await button(page, en.confirm.button).click();
  await expect(alert(page)).toContainText(en.errors.expired);
  await page.getByRole("link", { name: en.newLink }).click();
  await expect(page).toHaveURL("/en/sign-up");
});

test("a password refused at confirmation is chosen again", async ({ page }, info) => {
  test.skip(!fake, "emailed links come from the stand-in server");
  const email = await makeUser(info, "refused");
  await page.goto(`/en/confirm?token_hash=${link(email)}`);
  await page.getByLabel(en.password, { exact: true }).fill("made-up-refused-password");
  await button(page, en.confirm.button).click();
  await expect(page).toHaveURL("/en/reset-password");
  await expect(page.getByText(en.reset.confirmed)).toBeVisible();
  await page.getByLabel(en.newPassword, { exact: true }).fill(`${password}-new`);
  await button(page, en.reset.button).click();
  await expect(page).toHaveURL(/\/en\/onboarding$/);
});

test("a reset link takes a different password, then signs in", async ({ page }, info) => {
  test.skip(!fake, "emailed links come from the stand-in server");
  const email = await makeUser(info, "reset");
  await page.goto(`/en/reset-password?token_hash=${link(email)}`);
  const secret = page.getByLabel(en.newPassword, { exact: true });
  await secret.fill(password);
  await button(page, en.reset.button).click();
  await expect(alert(page)).toHaveText(en.errors.same);
  await expect(secret).toHaveValue(password);
  // The link is used up by now; the browser that used it may still finish.
  await secret.fill(`${password}-new`);
  await button(page, en.reset.button).click();
  await expect(page).toHaveURL(/\/en\/onboarding$/);
});

test("a link that cannot be used says so", async ({ page, context }) => {
  await page.goto("/fr/confirm");
  await expect(page).toHaveURL("/fr/sign-in?link=expired");
  await expect(alert(page)).toHaveText(fr.errors.expired);

  await signIn(context, await makeUser(test.info(), "no-link"));
  await page.goto("/en/reset-password");
  await page.getByLabel(en.newPassword, { exact: true }).fill(`${password}-new`);
  await button(page, en.reset.button).click();
  await expect(alert(page)).toContainText(en.errors.expired);
});

test("nothing loops, and reduced motion keeps everything still", async ({ browser, page }) => {
  await page.goto("/en/sign-up");
  await expect(heading(page)).toBeVisible();
  const loops = () =>
    document
      .getAnimations()
      .filter((one) => one.effect?.getTiming().iterations === Infinity)
      .map((one) => (one as CSSAnimation).animationName);
  expect(await page.evaluate(loops)).toEqual([]);

  const context = await browser.newContext({ reducedMotion: "reduce" });
  const still = await context.newPage();
  await still.goto(page.url());
  await expect(heading(still)).toBeVisible();
  expect(await still.evaluate(() => document.getAnimations().length)).toBe(0);
  await context.close();
});
