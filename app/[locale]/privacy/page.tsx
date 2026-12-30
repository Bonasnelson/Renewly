import { getTranslations, setRequestLocale } from "next-intl/server";
import { PublicHeader } from "@/components/public-header";

const sections = ["who", "what", "why", "where", "email", "files", "push", "calendar", "keep", "rights", "access"] as const;

export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("privacy");
  // Read at build time: the address stays out of the public repository.
  const contact = process.env.PRIVACY_CONTACT_EMAIL?.trim() ?? "";

  return (
    <div className="mx-auto grid max-w-[960px] gap-4 p-4 pb-12">
      <PublicHeader locale={locale} path="/privacy" />
      <main className="rounded-lg bg-surface p-5">
        <article className="max-w-[68ch]">
          <h1 className="text-h1">{t("title")}</h1>
          <p className="mt-3 text-muted">{t("version")}</p>
          {sections.map((section) => (
            <section key={section}>
              <h2 className="mt-5 mb-1 text-h2">{t(`${section}.title`)}</h2>
              <p>
                {section === "who"
                  ? t(contact ? "who.body" : "who.noContact", { contact })
                  : t(`${section}.body`)}
              </p>
            </section>
          ))}
          <a
            href={`/${locale}`}
            className="mt-5 inline-flex h-11 items-center rounded-full border-[1.5px] border-control px-5 font-semibold"
          >
            {t("back")}
          </a>
        </article>
      </main>
    </div>
  );
}
