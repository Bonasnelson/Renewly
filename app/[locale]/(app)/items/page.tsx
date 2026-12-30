import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemList } from "@/components/item-list";
import { primary } from "@/components/item-styles";
import { parseFilters } from "@/lib/items/items";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("items.title")} - ${t("common.appName")}` };
}

export default async function ItemsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("items");
  const filters = parseFilters(await searchParams);

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/items/new`} className={primary}>{t("add")}</Link>
      </div>
      {/* The key makes the filter fields follow the address. */}
      <ItemList key={JSON.stringify(filters)} locale={locale} filters={filters} />
    </>
  );
}
