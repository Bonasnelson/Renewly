import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("items.title")} - ${t("common.appName")}` };
}

export default async function ItemsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("items");

  return (
    <>
      <h1 className="mb-5 text-lead min-[701px]:text-h1">{t("title")}</h1>
      <section className="rounded-lg bg-surface p-4 min-[701px]:p-5">
        <p>{t("empty")}</p>
      </section>
    </>
  );
}
