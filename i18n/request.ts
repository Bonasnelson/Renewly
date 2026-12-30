import { hasLocale } from "next-intl";
import { getRequestConfig } from "next-intl/server";
import { screens } from "@/messages/screens";
import { routing } from "./routing";

export default getRequestConfig(async ({ requestLocale }) => {
  const requested = await requestLocale;
  const locale = hasLocale(routing.locales, requested) ? requested : routing.defaultLocale;
  const messages = Object.fromEntries(
    await Promise.all(
      screens.map(async (screen) => [
        screen,
        (await import(`../messages/${locale}/${screen}.json`)).default,
      ]),
    ),
  );
  return { locale, messages };
});
