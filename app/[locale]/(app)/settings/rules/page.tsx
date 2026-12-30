import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { ReminderRules } from "@/components/reminder-rules";
import { button } from "@/components/item-styles";
import { LoadFailed } from "@/components/item-load-failed";
import { readRules } from "@/lib/items/rules";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("settings.rules.title")} - ${t("common.appName")}` };
}

async function load() {
  const client = await createClient();
  if (!client) return null;
  try {
    const profile = await readProfile(client);
    return { ...(await readRules(client)), currency: profile.currency };
  } catch {
    return null;
  }
}

export default async function RulesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("settings.rules");
  const data = await load();

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/settings`} className={button}>{t("back")}</Link>
      </div>
      {data ? <ReminderRules locale={locale} {...data} /> : <LoadFailed href={`/${locale}/settings/rules`} />}
    </>
  );
}
