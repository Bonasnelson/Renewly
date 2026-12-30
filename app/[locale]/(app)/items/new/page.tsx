import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemFormPage } from "@/components/item-form-page";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("items.add")} - ${t("common.appName")}` };
}

export default async function NewItemPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ItemFormPage locale={locale} />;
}
