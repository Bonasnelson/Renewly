import { defineConfig } from "@playwright/test";
import { baseURL, fake, publishableKey, supabaseUrl } from "./tests/e2e/env";

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: ".tmp/e2e",
  fullyParallel: true,
  // Each worker is a browser beside the app's own server. Playwright's default of half the processors
  // starves a laptop until a form takes longer to answer than a check waits.
  workers: process.env.CI ? undefined : "25%",
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  // Locally the installed Edge; CI installs Playwright's Chromium.
  use: { baseURL, channel: process.env.CI ? undefined : "msedge", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: { viewport: { width: 1440, height: 900 } } },
    { name: "phone", use: { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } },
  ],
  webServer: [
    ...(fake
      ? [{ command: "node tests/e2e/fake-supabase.mjs", url: `${supabaseUrl}/health`, reuseExistingServer: false }]
      : []),
    {
      // A production build: its values are baked in, so rebuild before using `.next` for anything else.
      command: "npm run build && npm run start -- -p 3126",
      url: `${baseURL}/en`,
      reuseExistingServer: false,
      timeout: 240_000,
      // Set here so that .env.local, with the hosted project's values, never applies.
      env: {
        NEXT_PUBLIC_SUPABASE_URL: supabaseUrl,
        NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: publishableKey,
        NEXT_PUBLIC_GOOGLE_CLIENT_ID: "fake.apps.googleusercontent.com",
        // Cloudflare's published always-pass test key; the specs stand in for its script.
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "1x00000000000000000000AA",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: `B${"A".repeat(86)}`,
      },
    },
  ],
});
