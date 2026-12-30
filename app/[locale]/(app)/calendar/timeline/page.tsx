import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Mark } from "@/components/date-mark";
import { LoadFailed } from "@/components/item-load-failed";
import { button, tile } from "@/components/item-styles";
import { calendarRange, readEntries, type PlanEntry } from "@/lib/calendar/entries";
import { timeline } from "@/lib/calendar/timeline";
import { todayIn } from "@/lib/items/items";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("calendar.timeline.title")} - ${t("common.appName")}` };
}

async function load() {
  const client = await createClient();
  if (!client) return null;
  try {
    const today = todayIn((await readProfile(client)).timezone);
    const range = calendarRange(today);
    return timeline(await readEntries(client, range.from, range.to), today);
  } catch {
    return null;
  }
}

export default async function TimelinePage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("calendar");
  const items = await getTranslations("items");
  const data = await load();

  // The dates are calendar days: no time zone may move them.
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(`${locale}-CA`, { ...options, timeZone: "UTC" });
  const day = format({ month: "short", day: "numeric" });
  const full = format({ year: "numeric", month: "short", day: "numeric" });
  const month = format({ month: "long", year: "numeric" });

  const word = (entry: PlanEntry) =>
    entry.kind === "expected" ? t("expectedWord") : entry.kind === "contract_end" ? t("contractWord") : entry.kept ? t("keptWord") : null;

  const rows = (entries: PlanEntry[], date: Intl.DateTimeFormat) => (
    <ul className="mt-2">
      {entries.map((entry) => (
        <li key={`${entry.kind}-${entry.item_id}-${entry.on_date}`} className="border-t border-border">
          <Link href={`/${locale}/items/${entry.item_id}`} className="flex min-h-13 items-center gap-3 py-1">
            <time dateTime={entry.on_date} className="min-w-16 tabular-nums">{date.format(new Date(entry.on_date))}</time>
            <Mark kind={entry.kind} />
            <span className="min-w-0 wrap-anywhere">
              {entry.name}
              <span className="block text-small text-muted">
                {[items(`categories.${entry.category}`), word(entry)].filter(Boolean).join(" · ")}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("timeline.title")}</h1>
        <Link href={`/${locale}/calendar`} className={button}>{t("timeline.back")}</Link>
      </div>
      <p className="mb-5 text-muted">{t("timeline.intro")}</p>
      {!data ? (
        <LoadFailed href={`/${locale}/calendar/timeline`} />
      ) : (
        <div className="flex max-w-3xl flex-col gap-4">
          {data.overdue.length > 0 && (
            <section className={tile}>
              <h2 className="text-h2 text-warning">{t("timeline.overdue")}</h2>
              {rows(data.overdue, full)}
            </section>
          )}
          {data.months.map((group) => (
            <section key={group.month} className={tile}>
              <h2 className="text-h2 first-letter:uppercase">{month.format(new Date(`${group.month}-01`))}</h2>
              {rows(group.entries, day)}
            </section>
          ))}
          {!data.months.length && <p className={tile}>{t("timeline.empty")}</p>}
        </div>
      )}
    </>
  );
}
