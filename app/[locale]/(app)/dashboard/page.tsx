import type { Metadata } from "next";
import { Fragment } from "react";
import Link from "next/link";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Decisions } from "@/components/decisions";
import { DashboardCards } from "@/components/dashboard-cards";
import { Bars } from "@/components/figure-bars";
import { FigureList, FigureRows } from "@/components/figure-rows";
import { LoadFailed } from "@/components/item-load-failed";
import { button, pairs, primary, tile } from "@/components/item-styles";
import { addDays, readEntries } from "@/lib/calendar/entries";
import { shownCards, type Card } from "@/lib/dashboard/cards";
import { readiness, sameDay } from "@/lib/dashboard/priorities";
import {
  dueBy, groups, lookBack, pickCurrency, currenciesOf, readFigures, readKeptUp, recurring, share, type Group,
} from "@/lib/dashboard/figures";
import { addMonths, forecast } from "@/lib/forecast/forecast";
import { categories, daysBetween } from "@/lib/items/items";
import { readDevices } from "@/lib/push/devices";
import { readProfile, suggestNextDate, type Item, type ItemEvent } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

/** Decisions shown on the page; the rest are behind "See all". */
const shownDecisions = 4;

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("dashboard.title")} - ${t("common.appName")}` };
}

async function load() {
  const client = await createClient();
  if (!client) return null;
  try {
    const profile = await readProfile(client);
    const figures = await readFigures(client);
    const { today } = figures;
    const [kept, entries, events] = await Promise.all([
      readKeptUp(client, lookBack(today, "12m"), today),
      readEntries(client, today, addDays(today, 90)),
      client.from("item_events").select("id, item_id, type, at").order("at", { ascending: false }).limit(5),
    ]);
    if (events.error) throw events.error;

    const decide = groups(figures.items).decide.sort((a, b) => a.due_date!.localeCompare(b.due_date!));
    const first = decide.slice(0, shownDecisions).map((item) => item.id);
    const { data, error } = first.length
      ? await client.from("item_list").select("*").in("id", first)
      : { data: [], error: null };
    if (error) throw error;
    const rows = await Promise.all(
      first.flatMap((id) => (data as Item[]).filter((item) => item.id === id)).map(async (item) => ({
        item,
        suggested: item.recurrence_unit
          ? await suggestNextDate(client, {
              p_due_date: item.due_date,
              p_recurrence_unit: item.recurrence_unit,
              p_recurrence_interval: item.recurrence_interval,
            })
          : null,
      })),
    );
    // Only advice: a failed read hides the line, it does not fail the page.
    const noDevice = !!process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY
      && (await readDevices(client).then((devices) => devices.length === 0, () => false));
    // A choice that cannot be read shows every card.
    const chosen = await client.from("profiles").select("dashboard_cards").maybeSingle();
    return {
      figures, kept, entries, decide, rows, noDevice, own: profile.currency,
      shown: shownCards((chosen.data?.dashboard_cards as string[] | null | undefined) ?? null),
      events: events.data as (Pick<ItemEvent, "id" | "type" | "at"> & { item_id: string })[],
      timezone: profile.timezone,
    };
  } catch {
    return null;
  }
}

export default async function DashboardPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("dashboard");
  const items = await getTranslations("items");
  const format = await getFormatter();
  const query = await searchParams;
  const data = await load();

  const heading = <h1 className="mb-5 text-lead min-[701px]:text-h1">{t("title")}</h1>;
  if (!data) return <>{heading}<LoadFailed href={`/${locale}/dashboard`} /></>;
  const { figures, kept, entries, decide, rows, events, noDevice, own, timezone, shown } = data;
  if (!figures.items.length) {
    return (
      <>
        {heading}
        <section className={`${tile} flex flex-col items-start gap-3`}>
          <p>{t("empty")}</p>
          <Link href={`/${locale}/items/new`} className={primary}>{t("add")}</Link>
        </section>
      </>
    );
  }

  const { today } = figures;
  const found = groups(figures.items);
  const currency = pickCurrency(found.active, query.currency, own);
  const costs = recurring(figures.items, currency);
  const onTime = share(kept);
  const date = (value: string) => format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" });
  const money = (value: number) => format.number(value, { style: "currency", currency });
  const here = (more: Record<string, string> = {}) => {
    const text = new URLSearchParams({ ...(query.currency ? { currency } : {}), ...more }).toString();
    return `/${locale}/dashboard${text ? `?${text}` : ""}`;
  };

  const repeating = found.active.filter((item) => item.repeats);
  const amounts = forecast(figures, currency);
  const months = amounts.months.slice(0, 12);
  const amountEnds = {
    amounts30: addDays(today, 30), amounts90: addDays(today, 90),
    amounts6: addMonths(today, 6), amounts12: addMonths(today, 12),
  };
  const dueIn = (month: string) => {
    const ids = new Set(
      figures.dates.filter((d) => d.date >= today && d.date.startsWith(month) && d.currency === currency).map((d) => d.item_id),
    );
    return found.active.filter((item) => item.status !== "overdue" && ids.has(item.id));
  };
  const monthName = (month: string, style: "short" | "long") =>
    format.dateTime(new Date(`${month}-01`), { month: style, year: "numeric", timeZone: "UTC" });

  const asked = typeof query.list === "string" ? query.list : "";
  const askedMonth = typeof query.month === "string" && /^\d{4}-\d\d$/.test(query.month) ? query.month : "";
  const list =
    asked === "recurring"
      ? { title: t("lists.recurring"), items: repeating.filter((item) => item.currency === currency && item.yearly_cost !== null) }
      : Object.hasOwn(amountEnds, asked)
        ? { title: t(`lists.${asked as keyof typeof amountEnds}`), items: dueBy(figures, amountEnds[asked as keyof typeof amountEnds], currency) }
      : Object.hasOwn(found, asked)
        ? { title: t(`lists.${asked as Group}`), items: found[asked as Group] }
        : askedMonth
          ? { title: t("lists.month", { month: monthName(askedMonth, "long") }), items: dueIn(askedMonth) }
          : null;
  const reminders = (all: typeof found.pending) => all.reduce((sum, item) => sum + item.pending_reminders, 0);

  const summaries = rows.map(({ item, suggested }) => {
    const days = daysBetween(today, item.due_date);
    return {
      item,
      suggested,
      pending: decide.find((each) => each.id === item.id)!.pending_reminders,
      summary: (
        <Link href={`/${locale}/items/${item.id}`} className="block min-h-11">
          <span className="block font-semibold wrap-anywhere">{item.name}</span>
          <span className={`block text-small ${item.status === "overdue" ? "text-warning" : "text-muted"}`}>
            {date(item.due_date)}, {days === 0 ? items("today") : days < 0 ? items("late", { days: -days }) : items("inDays", { days })}
          </span>
        </Link>
      ),
    };
  });
  const coming = found.active.filter((item) => item.status !== "overdue" && !rows.some((row) => row.item.id === item.id));
  const marks = entries.map((entry) => ({ ...entry, at: (daysBetween(today, entry.on_date) / 90) * 100 }));

  const figure = (label: string, value: string, href: string, note?: string) => (
    <li>
      <Link href={href} scroll={false} className="block min-h-11 py-1 hover:bg-background">
        <span className="block text-small text-muted">{label}</span>
        <span className="block text-lead tabular-nums">{value}</span>
        {note && <span className="block text-small text-muted">{note}</span>}
      </Link>
    </li>
  );

  const ready = readiness(figures.items);
  const busyDays = sameDay(today, figures.items, figures.dates);
  const sections: Record<Card, React.ReactNode> = {
    // The green block is for what needs the user now: none when nothing does.
    decide: (
      <section
        aria-labelledby="decide"
        className={`rounded-lg p-4 min-[701px]:p-5 min-[1100px]:col-span-5 ${decide.length ? "bg-primary text-on-primary" : "bg-surface"}`}
      >
        <h2 id="decide" className="text-h2">{t("decide", { count: decide.length })}</h2>
        <div className={summaries.length ? "mt-3 rounded-md bg-surface px-3 text-text" : ""}>
          <Decisions locale={locale} rows={summaries} />
        </div>
        {decide.length > shownDecisions && (
          <Link href={here({ list: "decide" })} scroll={false} className="mt-2 inline-flex min-h-11 items-center font-semibold underline focus-visible:outline-on-primary">
            {t("seeAll", { count: decide.length })}
          </Link>
        )}
      </section>
    ),
    next90: (
      <section aria-labelledby="next90" className={`${tile} min-[1100px]:col-span-7`}>
        <h2 id="next90" className="text-h2">{t("next90")}</h2>
        {/* A picture of the same dates that the list and the bars name. */}
        <div aria-hidden className="relative mx-2 mt-3 h-10">
          <span className="absolute inset-x-0 bottom-0 h-px bg-control" />
          {marks.map((mark) => (
            <span
              key={mark.reminder_id ?? `${mark.kind}-${mark.item_id}-${mark.on_date}`}
              style={{ left: `${mark.at}%` }}
              className={`absolute -translate-x-1/2 ${
                mark.kind === "reminder"
                  ? "bottom-7 size-2 rounded-full bg-accent"
                  : mark.kind === "expected"
                    ? "bottom-0 h-6 w-1 rounded-mark border border-accent"
                    : "bottom-0 h-6 w-0.5 rounded-mark bg-accent"
              }`}
            />
          ))}
        </div>
        <p className="mt-1 mb-2 text-small text-muted">{t("rulerNote")}</p>
        <Bars
          bars={(["to7", "to30", "to60", "to90", "later"] as const).map((key) => ({
            key,
            label: t(`buckets.${key}`),
            value: found[key].length,
            text: format.number(found[key].length),
            href: here({ list: key }),
          }))}
        />
      </section>
    ),
    coming: (
      <section aria-labelledby="coming" className={`${tile} min-[1100px]:col-span-7`}>
        <h2 id="coming" className="text-h2">{t("coming")}</h2>
        {coming.length ? <FigureRows locale={locale} items={coming.slice(0, 6)} /> : <p className="mt-2 text-muted">{t("nothingComing")}</p>}
        <Link href={`/${locale}/items`} className="mt-2 inline-flex min-h-11 items-center font-semibold underline">{t("allItems")}</Link>
      </section>
    ),
    figures: (
      <section aria-labelledby="figures" className={`${tile} min-[1100px]:col-span-5`}>
        <h2 id="figures" className="text-h2">{t("figures")}</h2>
        <ul className={`mt-2 ${pairs}`}>
          {figure(t("active"), format.number(found.active.length), here({ list: "active" }))}
          {figure(t("dueSoon"), format.number(found.due30.length), here({ list: "due30" }))}
          {figure(t("overdue"), format.number(found.overdue.length), here({ list: "overdue" }))}
          {figure(t("pending"), format.number(reminders(found.pending)), here({ list: "pending" }))}
          {figure(
            t("yearly"),
            money(costs.yearly),
            here({ list: "recurring" }),
            costs.unknown > 0 ? t("unknownCost", { count: costs.unknown }) : undefined,
          )}
          {figure(
            t("onTime"),
            onTime.percent === null ? t("noHistory") : format.number(onTime.percent / 100, { style: "percent" }),
            `/${locale}/analytics`,
          )}
        </ul>
      </section>
    ),
    readiness: (
      <section aria-labelledby="readiness" className={`${tile} min-[1100px]:col-span-6`}>
        <h2 id="readiness" className="text-h2">{t("readiness.title")}</h2>
        {ready.score === null ? (
          <p className="mt-2 text-muted">{t("readiness.none")}</p>
        ) : (
          <>
            <p className="mt-2 text-figure tabular-nums">{format.number(ready.score / 100, { style: "percent" })}</p>
            <p className="text-muted">{t("readiness.score", { ready: ready.ready, total: ready.total })}</p>
            {ready.lacking.length > 0 && (
              <>
                <h3 className="mt-3 font-semibold">{t("readiness.lowers")}</h3>
                <ul>
                  {ready.lacking.slice(0, 5).map(({ item, missing }) => (
                    <li key={item.id} className="border-t border-border">
                      <Link href={`/${locale}/items/${item.id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 hover:bg-background">
                        <span className="wrap-anywhere">{item.name}</span>
                        <span className="text-small text-muted">{missing.map((each) => t(`readiness.${each}`)).join(", ")}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {ready.lacking.length > 5 && <p className="text-small text-muted">{t("readiness.more", { count: ready.lacking.length - 5 })}</p>}
              </>
            )}
          </>
        )}
      </section>
    ),
    sameDay: (
      <section aria-labelledby="busy" className={`${tile} min-[1100px]:col-span-6`}>
        <h2 id="busy" className="text-h2">{t("sameDay.title")}</h2>
        <p className="mt-2 text-muted">{t(busyDays.length ? "sameDay.intro" : "sameDay.none")}</p>
        <ul>
          {busyDays.slice(0, 5).map((day) => (
            <li key={day.date} className="border-t border-border py-2">
              <p className="font-semibold">{date(day.date)}, {t("sameDay.count", { count: day.items.length })}</p>
              <ul className="flex flex-wrap gap-x-3">
                {day.items.map((item) => (
                  <li key={item.id}>
                    <Link href={`/${locale}/items/${item.id}`} className="inline-flex min-h-11 items-center underline wrap-anywhere">{item.name}</Link>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>
    ),
    costs: (
      <section aria-labelledby="costs" className={`${tile} min-[1100px]:col-span-8`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="costs" className="text-h2">{t("amountsDue")}</h2>
          {currenciesOf(found.active).length > 1 && (
            <p className="flex items-center gap-1">
              <span className="text-small text-muted">{t("currency")}</span>
              {currenciesOf(found.active).map((each) => (
                <Link
                  key={each}
                  href={`/${locale}/dashboard?currency=${each}`}
                  scroll={false}
                  aria-current={each === currency ? "true" : undefined}
                  className="inline-flex min-h-11 items-center px-2 underline aria-[current=true]:font-semibold aria-[current=true]:no-underline"
                >
                  {each}
                </Link>
              ))}
            </p>
          )}
        </div>
        <ul className={`mt-2 ${pairs} min-[701px]:*:basis-[calc(25%-0.5625rem)]`}>
          {(["amounts30", "amounts90", "amounts6", "amounts12"] as const).map((key, index) => (
            <Fragment key={key}>
              {figure(t(key), money([amounts.days30, amounts.days90, amounts.months6, amounts.months12][index]), here({ list: key }))}
            </Fragment>
          ))}
        </ul>
        <h3 className="mt-3 mb-1 font-semibold">{t("byMonth")}</h3>
        <Bars
          columns
          bars={months.map(({ month, total }) => ({
            key: month,
            label: monthName(month, "short"),
            value: total,
            text: money(total),
            short: format.number(total, { style: "currency", currency, notation: "compact", minimumFractionDigits: 0, maximumFractionDigits: 1 }),
            href: here({ month }),
          }))}
        />
        {amounts.unknown > 0 && <p className="mt-2 text-small text-muted">{t("unknownDue", { count: amounts.unknown })}</p>}
      </section>
    ),
    categories: (
      <section aria-labelledby="categories" className={`${tile} min-[1100px]:col-span-4`}>
        <h2 id="categories" className="text-h2">{t("byCategory")}</h2>
        <Bars
          bars={categories
            .map((category) => ({ category, count: found.active.filter((item) => item.category === category).length }))
            .filter(({ count }) => count > 0)
            .map(({ category, count }) => ({
              key: category,
              label: items(`categories.${category}`),
              value: count,
              text: format.number(count),
              href: `/${locale}/items?category=${category}`,
            }))}
        />
      </section>
    ),
    activity: (
      <section aria-labelledby="activity" className={`${tile} min-[1100px]:col-span-12`}>
        <h2 id="activity" className="text-h2">{t("activity")}</h2>
        {events.length === 0 && <p className="mt-2 text-muted">{t("noActivity")}</p>}
        <ul>
          {events.map((event) => (
            <li key={`${event.item_id}-${event.id}`} className="border-t border-border first:mt-2">
              <Link href={`/${locale}/items/${event.item_id}`} className="flex min-h-11 flex-wrap items-center justify-between gap-2 hover:bg-background">
                <span className="wrap-anywhere">
                  {t("activityLine", { name: figures.items.find((item) => item.id === event.item_id)?.name ?? "", event: t(`events.${event.type}`) })}
                </span>
                <span className="text-small text-muted">{format.dateTime(new Date(event.at), { dateStyle: "medium", timeZone: timezone })}</span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    ),
  };

  return (
    <>
      {heading}
      {list && (
        <FigureList title={list.title} count={asked === "pending" ? reminders(list.items) : list.items.length} back={here()}>
          <FigureRows locale={locale} items={list.items} reminders={asked === "pending"} />
        </FigureList>
      )}
      {noDevice && (
        <section className={`${tile} mb-4 flex flex-wrap items-center justify-between gap-3`}>
          <p>{t("noDevice")}</p>
          <Link href={`/${locale}/settings`} className={button}>{t("noDeviceAction")}</Link>
        </section>
      )}
      <div className="grid gap-4 min-[1100px]:grid-cols-12">
        {shown.map((card) => (
          <Fragment key={card}>{sections[card]}</Fragment>
        ))}
      </div>
      <DashboardCards key={shown.join()} shown={shown} />
    </>
  );
}
