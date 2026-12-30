import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { LoadFailed } from "@/components/item-load-failed";
import { button } from "@/components/item-styles";
import { TemplateForm } from "@/components/template-form";
import { todayIn } from "@/lib/items/items";
import { readProfile } from "@/lib/items/store";
import { templates, type LifeEvent } from "@/lib/items/templates";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page reads one person's settings: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("items.templates.title")} - ${t("common.appName")}` };
}

async function readToday() {
  const client = await createClient();
  if (!client) return null;
  try {
    return todayIn((await readProfile(client)).timezone);
  } catch {
    return null;
  }
}

export default async function TemplatesPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("items");
  const today = await readToday();

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("templates.title")}</h1>
        <Link href={`/${locale}/items`} className={button}>{t("back")}</Link>
      </div>
      <p className="mb-5 text-muted">{t("templates.intro")}</p>
      {today ? (
        <div className="grid items-start gap-4 min-[1100px]:grid-cols-2">
          {(Object.keys(templates) as LifeEvent[]).map((event) => (
            <TemplateForm key={event} locale={locale} event={event} today={today} />
          ))}
        </div>
      ) : (
        <LoadFailed href={`/${locale}/items/templates`} />
      )}
    </>
  );
}
