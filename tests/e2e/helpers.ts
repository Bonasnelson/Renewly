import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { baseURL, publishableKey, secretKey, supabaseUrl } from "./env";

// For the temporary database only, which holds nothing but what these tests write.
const password = "made-up-test-password";

/**
 * One user per purpose and width, so tests running together never share one. The addresses are
 * fixed because the sign-up list (supabase/seed.sql) must name them.
 */
export async function testUser(info: TestInfo, purpose: "save" | "fail" | "signout" | "return" | "screens" | "items" | "calendar" | "push" | "dashboard" | "feed" | "account" | "everywhere" | "leave" | "import" | "onboarding" | "cards" | "notices" | "files" | "wide") {
  const email = `e2e-${info.project.name}-${purpose}@example.com`;
  const admin = createClient(supabaseUrl, secretKey, { auth: { persistSession: false } });
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error && error.code !== "email_exists") throw error;
  return email;
}

/** Google cannot be driven by a test: sign in by password and give the browser the app's cookies. */
export async function signIn(context: BrowserContext, email: string) {
  const jar = new Map<string, string>();
  const client = createServerClient(supabaseUrl, publishableKey, {
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw error;
  expect(jar.size, "session cookies").toBeGreaterThan(0);
  await context.addCookies([...jar].map(([name, value]) => ({ name, value, url: baseURL })));
}

/**
 * No accessibility violation. After a navigation or a save, Next removes the old title a moment before
 * the new one arrives, so wait for it: a scan in between reports a page without a title.
 */
export async function clean(page: Page) {
  await expect(page).toHaveTitle(/Renewly$/);
  expect((await new AxeBuilder({ page }).analyze()).violations).toEqual([]);
}

/** Every test gets a stand-in for Google's script: none may leave this computer. */
export const test = base.extend({
  context: async ({ context }, run) => {
    await stubGoogle(context);
    await run(context);
  },
});

async function stubGoogle(context: BrowserContext) {
  await context.route("https://accounts.google.com/**", (route) =>
    route.fulfill({
      contentType: "text/javascript",
      body: `window.google = { accounts: { id: {
        initialize() {},
        renderButton(parent) {
          const button = document.createElement("button");
          button.type = "button";
          button.textContent = "Google";
          button.style.cssText = "width:100%;min-height:44px";
          parent.replaceChildren(button);
        },
      } } };`,
    }),
  );
}
