import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CustomEditor } from "@/components/custom-editor";
import { button } from "@/components/item-styles";
import { LoadFailed } from "@/components/item-load-failed";
import { readCustom } from "@/lib/items/custom";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("settings.custom.title")} - ${t("common.appName")}` };
}

export default async function CategoriesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("settings.custom");
  const client = await createClient();
  const data = client && (await readCustom(client).catch(() => null));

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/settings`} className={button}>{t("back")}</Link>
      </div>
      {data ? <CustomEditor {...data} /> : <LoadFailed href={`/${locale}/settings/categories`} />}
    </>
  );
}
