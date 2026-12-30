import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemImport } from "@/components/item-import";
import { button, tile } from "@/components/item-styles";
import { itemColumns } from "@/lib/import/items";
import { categories } from "@/lib/items/items";

type Props = { params: Promise<{ locale: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("import.title")} - ${t("common.appName")}` };
}

// The column names are the export's, in English, in both languages.
const template = `data:text/csv;charset=utf-8,${encodeURIComponent(`${itemColumns.join(",")}\r\n`)}`;

export default async function ImportPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("import");

  return (
    <div className="max-w-2xl">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/items`} className={button}>{t("back")}</Link>
      </div>
      <section className={`${tile} mb-4 flex flex-col items-start gap-2`}>
        <p>{t("intro")}</p>
        <p className="text-small text-muted">{t("columns")}</p>
        <p className="text-small text-muted wrap-anywhere">{t("categories", { list: categories.join(", ") })}</p>
        <p className="text-small text-muted">{t("values")}</p>
        <a href={template} download="renewly-items.csv" className={button}>{t("template")}</a>
      </section>
      <ItemImport locale={locale} />
    </div>
  );
}
