import { createTranslator } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";
import PrivacyPage from "@/app/[locale]/privacy/page";
import en from "@/messages/en/privacy.json";
import fr from "@/messages/fr/privacy.json";
import { routing } from "@/i18n/routing";

const language = vi.hoisted(() => ({ now: "en" }));

vi.mock("next-intl/server", () => ({
  setRequestLocale: (locale: string) => (language.now = locale),
  getTranslations: async () =>
    createTranslator({ locale: language.now, messages: { privacy: language.now === "fr" ? fr : en }, namespace: "privacy" }),
}));
vi.mock("@/components/public-header", () => ({ PublicHeader: () => null }));

const html = async (locale: string) =>
  renderToStaticMarkup(await PrivacyPage({ params: Promise.resolve({ locale }) }));

afterEach(() => vi.unstubAllEnvs());

test.each(routing.locales)("%s: shows the contact address from the settings", async (locale) => {
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", " privacy@example.com ");
  expect(await html(locale)).toContain("privacy@example.com.");
});

test.each(routing.locales)("%s: without an address, no placeholder reaches visitors", async (locale) => {
  vi.stubEnv("PRIVACY_CONTACT_EMAIL", "");
  const page = (await html(locale)).replace(/<[^>]*>/g, " ");
  expect(page).not.toMatch(/\[|\{contact\}/);
  expect(page).toContain((locale === "fr" ? fr : en).who.noContact.slice(-20));
});

test.each(routing.locales)("%s: every section of the policy is on the page", async (locale) => {
  const page = await html(locale);
  const messages: Record<string, unknown> = locale === "fr" ? fr : en;
  const sections = Object.values(messages).filter((value) => typeof value === "object") as { title: string }[];
  for (const { title } of sections) expect(page).toContain(`>${title}</h2>`);
});
