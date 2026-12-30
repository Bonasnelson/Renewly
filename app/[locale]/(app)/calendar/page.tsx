import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarView } from "@/components/calendar-view";
import { LoadFailed } from "@/components/item-load-failed";
import { button } from "@/components/item-styles";
import { calendarRange, readEntries } from "@/lib/calendar/entries";
import { todayIn } from "@/lib/items/items";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("calendar.title")} - ${t("common.appName")}` };
}

async function load() {
  const client = await createClient();
  if (!client) return null;
  try {
    const today = todayIn((await readProfile(client)).timezone);
    const range = calendarRange(today);
    return { today, ...range, entries: await readEntries(client, range.from, range.to) };
  } catch {
    return null;
  }
}

export default async function CalendarPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("calendar");
  const data = await load();

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/calendar/timeline`} className={button}>{t("timeline.open")}</Link>
      </div>
      {data ? <CalendarView {...data} /> : <LoadFailed href={`/${locale}/calendar`} />}
    </>
  );
}
