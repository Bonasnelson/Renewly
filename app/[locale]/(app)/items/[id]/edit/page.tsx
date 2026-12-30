import type { Metadata } from "next";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ItemFormPage } from "@/components/item-form-page";

type Props = { params: Promise<{ locale: string; id: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("items.edit")} - ${t("common.appName")}` };
}

export default async function EditItemPage({ params }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  return <ItemFormPage locale={locale} id={id} />;
}
