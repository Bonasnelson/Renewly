import { getTranslations } from "next-intl/server";

/** Logo and the other language, for the pages anyone can open. */
export async function PublicHeader({ locale, path = "" }: { locale: string; path?: string }) {
  const t = await getTranslations("common");
  const other = locale === "fr" ? "en" : "fr";

  return (
    <header className="flex items-center justify-between gap-4">
      <a href={`/${locale}`} className="flex min-h-11 items-center text-lead">
        {t("appName")}
      </a>
      <a
        href={`/${other}${path}`}
        lang={other}
        hrefLang={other}
        className="flex h-11 items-center rounded-full border-[1.5px] border-control px-5 font-semibold"
      >
        {t("switchLanguage")}
      </a>
    </header>
  );
}
