import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { Bars } from "@/components/figure-bars";
import { FigureList, FigureRows } from "@/components/figure-rows";
import { LoadFailed } from "@/components/item-load-failed";
import { Select } from "@/components/item-select";
import { button, pairs, tile } from "@/components/item-styles";
import {
  ahead, currenciesOf, decisions, dueBy, groups, handledRows, lastReminders, lookBack, lookBacks, narrow, pickCurrency,
  readFigures, readKeptUp, recurring, share, sharesBy, stopped, timing, type Group,
} from "@/lib/dashboard/figures";
import { addDays } from "@/lib/calendar/entries";
import { forecast } from "@/lib/forecast/forecast";
import { categories, dueTypes } from "@/lib/items/items";
import { monthlySpending, readSpending } from "@/lib/items/money";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("analytics.title")} - ${t("common.appName")}` };
}

async function load(back: (typeof lookBacks)[number]) {
  const client = await createClient();
  if (!client) return null;
  try {
    const profile = await readProfile(client);
    const figures = await readFigures(client);
    const kept = await readKeptUp(client, lookBack(figures.today, back), figures.today);
    // The twelve months up to the end of this one. Apart from the rest: the page stands without them.
    const [year, month] = figures.today.split("-").map(Number);
    const day = (value: number) => new Date(value).toISOString().slice(0, 10);
    const spending = await readSpending(client, day(Date.UTC(year, month - 12, 1)), day(Date.UTC(year, month, 0))).catch(() => null);
    return { figures, kept, spending, own: profile.currency };
  } catch {
    return null;
  }
}

export default async function AnalyticsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("analytics");
  const dashboard = await getTranslations("dashboard");
  const items = await getTranslations("items");
  const reports = await getTranslations("reports");
  const savings = await getTranslations("savings");
  const format = await getFormatter();
  const query = await searchParams;
  const word = (key: string) => (typeof query[key] === "string" ? query[key] : "");
  const category = categories.find((each) => each === word("category")) ?? "";
  const type = dueTypes.find((each) => each === word("type")) ?? "";
  const back = lookBacks.find((each) => each === word("back")) ?? "12m";
  const data = await load(back);

  const heading = <h1 className="mb-5 text-lead min-[701px]:text-h1">{t("title")}</h1>;
  if (!data) return <>{heading}<LoadFailed href={`/${locale}/analytics`} /></>;

  const figures = narrow(data.figures, { category, type });
  const kept = data.kept.filter((row) => (!category || row.category === category) && (!type || row.due_type === type));
  const { today } = figures;
  const found = groups(figures.items);
  const currencies = currenciesOf(data.figures.items.filter((item) => item.state === "active"));
  const currency = pickCurrency(data.figures.items.filter((item) => item.state === "active"), word("currency"), data.own);
  const costs = recurring(figures.items, currency);
  const amounts = forecast(figures, currency);
  const onTime = share(kept);
  const spent = data.spending && monthlySpending(figures.items, data.spending.occurrences, data.spending.payments, currency);
  const money = (value: number) => format.number(value, { style: "currency", currency });
  const percent = (value: number | null) =>
    value === null ? dashboard("noHistory") : format.number(value / 100, { style: "percent" });
  const monthName = (month: string) =>
    format.dateTime(new Date(`${month}-01`), { month: "long", year: "numeric", timeZone: "UTC" });
  const day = (value: string) => format.dateTime(new Date(value), { month: "short", day: "numeric", timeZone: "UTC" });
  const name = (id: string) => figures.items.find((item) => item.id === id)?.name;

  /** This page with the same filters, plus what one link changes. */
  const here = (more: Record<string, string> = {}) => {
    const chosen = { category, type, currency: word("currency") && currency, back: back === "12m" ? "" : back, ...more };
    const text = new URLSearchParams(Object.entries(chosen).filter(([, value]) => value)).toString();
    return `/${locale}/analytics${text ? `?${text}` : ""}`;
  };

  const asked = word("list");
  const list = Object.hasOwn(found, asked)
    ? { title: dashboard(`lists.${asked as Group}`), items: found[asked as Group] }
    : asked === "recurring"
      ? { title: dashboard("lists.recurring"), items: found.active.filter((i) => i.repeats && i.currency === currency && i.yearly_cost !== null) }
      : asked === "stopped"
        ? { title: t("stopped"), items: figures.items.filter((i) => i.cancelled && i.currency === currency) }
        : asked === "amounts30" || asked === "amounts90"
          ? { title: t(asked), items: dueBy(figures, addDays(today, asked === "amounts30" ? 30 : 90), currency) }
          : null;
  const pick = word("handled");
  const rows = handledRows(kept, pick);
  const reminders = found.pending.reduce((sum, item) => sum + item.pending_reminders, 0);

  const bar = (key: string, label: string, value: number, text = format.number(value)) => ({
    key, label, value, text, href: here({ handled: key }),
  });
  const figure = (label: string, value: string, open?: string) => (
    <li key={label}>
      {open ? (
        <Link href={here({ list: open })} scroll={false} className="block min-h-11 py-1 hover:bg-background">
          <span className="block text-small text-muted">{label}</span>
          <span className="block text-lead tabular-nums">{value}</span>
        </Link>
      ) : (
        <div className="min-h-11 py-1">
          <span className="block text-small text-muted">{label}</span>
          <span className="block text-lead tabular-nums">{value}</span>
        </div>
      )}
    </li>
  );
  const fixes = ([["overdue", found.overdue], ["noReminder", found.noReminder], ["noCost", found.noCost]] as const).filter(
    ([, all]) => all.length,
  );

  return (
    <>
      {heading}
      <form action={`/${locale}/analytics`} className="mb-4 flex flex-wrap items-end gap-2">
        {back !== "12m" && <input type="hidden" name="back" value={back} />}
        <Select label={items("category")} name="category" defaultValue={category}>
          <option value="">{t("allCategories")}</option>
          {categories.map((value) => <option key={value} value={value}>{items(`categories.${value}`)}</option>)}
        </Select>
        <Select label={items("dueType")} name="type" defaultValue={type}>
          <option value="">{t("allTypes")}</option>
          {dueTypes.map((value) => <option key={value} value={value}>{items(`types.${value}`)}</option>)}
        </Select>
        {currencies.length > 1 && (
          <Select label={dashboard("currency")} name="currency" defaultValue={currency}>
            {currencies.map((value) => <option key={value} value={value}>{value}</option>)}
          </Select>
        )}
        <button type="submit" className={button}>{t("apply")}</button>
        <Link href={`/${locale}/analytics/savings`} className={`${button} ml-auto`}>{savings("title")}</Link>
        <Link href={`/${locale}/analytics/reports`} className={button}>{reports("title")}</Link>
      </form>

      {list && (
        <FigureList title={list.title} count={asked === "pending" ? reminders : list.items.length} back={here()}>
          <FigureRows locale={locale} items={list.items} reminders={asked === "pending"} />
        </FigureList>
      )}
      {rows.length > 0 && (
        <FigureList title={t("kept")} count={rows.length} back={here()}>
          <ul>
            {rows.map((row) => (
              <li key={`${row.item_id}-${row.due_date}`} className="border-t border-border first:mt-2">
                <Link href={`/${locale}/items/${row.item_id}`} className="flex min-h-11 items-center justify-between gap-3 hover:bg-background">
                  <span className="wrap-anywhere">{row.name}</span>
                  <span className="tabular-nums">{format.dateTime(new Date(row.due_date), { dateStyle: "medium", timeZone: "UTC" })}</span>
                </Link>
              </li>
            ))}
          </ul>
        </FigureList>
      )}

      <div className="grid gap-4 min-[1100px]:grid-cols-12">
        {fixes.length > 0 && (
          <section aria-labelledby="fix" className={`${tile} min-[1100px]:col-span-7`}>
            <h2 id="fix" className="text-h2">{t("worthFixing")}</h2>
            {fixes.map(([key, all]) => (
              <div key={key} className="mt-3">
                <h3 className="font-semibold">{dashboard(`lists.${key}`)} ({format.number(all.length)})</h3>
                <FigureRows locale={locale} items={all.slice(0, 5)} />
                {all.length > 5 && (
                  <Link href={here({ list: key })} scroll={false} className="inline-flex min-h-11 items-center font-semibold underline">
                    {dashboard("seeAll", { count: all.length })}
                  </Link>
                )}
              </div>
            ))}
          </section>
        )}

        <section aria-labelledby="now" className={`${tile} ${fixes.length ? "min-[1100px]:col-span-5" : "min-[1100px]:col-span-12"}`}>
          <h2 id="now" className="text-h2">{t("now")}</h2>
          <ul className={`mt-2 ${pairs}`}>
            {figure(dashboard("active"), format.number(found.active.length), "active")}
            {figure(t("decide"), format.number(found.decide.length), "decide")}
            {figure(dashboard("overdue"), format.number(found.overdue.length), "overdue")}
            {figure(t("due7"), format.number(found.due7.length), "due7")}
            {figure(dashboard("dueSoon"), format.number(found.due30.length), "due30")}
            {figure(t("due90"), format.number(found.due90.length), "due90")}
            {figure(dashboard("pending"), format.number(reminders), "pending")}
            {figure(t("auto"), format.number(found.auto.length), "auto")}
            {figure(t("once"), format.number(found.once.length), "once")}
          </ul>
        </section>

        <section aria-labelledby="kept" className={`${tile} min-[1100px]:col-span-12`}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 id="kept" className="text-h2">{t("kept")}</h2>
            <p className="flex flex-wrap gap-1">
              {lookBacks.map((each) => (
                <Link
                  key={each}
                  href={here({ back: each === "12m" ? "" : each })}
                  scroll={false}
                  aria-current={each === back ? "true" : undefined}
                  className="inline-flex min-h-11 items-center px-2 underline aria-[current=true]:font-semibold aria-[current=true]:no-underline"
                >
                  {t(`lookBack.${each}`)}
                </Link>
              ))}
            </p>
          </div>
          {onTime.percent === null ? (
            <p className="mt-2 text-muted">{dashboard("noHistory")}</p>
          ) : (
            <>
              <p className="text-figure tabular-nums">{percent(onTime.percent)}</p>
              <meter className="h-3 w-full max-w-115" min={0} max={100} value={onTime.percent} aria-label={dashboard("onTime")} />
              <p>{t("onTimeOf", { onTime: onTime.onTime, counted: onTime.counted })}</p>
            </>
          )}
          <p className="text-small text-muted">{t("apart", { count: onTime.apart })}</p>
          {onTime.counted > 0 && (
            <div className="mt-3 grid gap-x-8 gap-y-4 min-[1100px]:grid-cols-2">
              <div>
                <h3 className="font-semibold">{t("byMonth")}</h3>
                <Bars bars={sharesBy(kept.filter((r) => r.counted), (r) => r.due_date.slice(0, 7)).map((each) =>
                  bar(`month:${each.key}`, monthName(each.key), each.percent!, percent(each.percent)))} />
              </div>
              <div>
                <h3 className="font-semibold">{t("byCategory")}</h3>
                <Bars bars={sharesBy(kept.filter((r) => r.counted), (r) => r.category).map((each) =>
                  bar(`category:${each.key}`, items(`categories.${each.key as (typeof categories)[number]}`), each.percent!, percent(each.percent)))} />
              </div>
              <div>
                <h3 className="font-semibold">{t("timingTitle")}</h3>
                <Bars bars={(Object.entries(timing(kept)) as [keyof ReturnType<typeof timing>, number][]).map(([key, value]) =>
                  bar(`timing:${key}`, t(`timing.${key}`), value))} />
              </div>
              <div>
                <h3 className="font-semibold">{t("lastReminder")}</h3>
                <Bars bars={lastReminders(kept).map(({ days, count }) =>
                  bar(`reminder:${days ?? "none"}`, days === null ? t("noReminder") : t("reminderBefore", { days }), count))} />
              </div>
              <div>
                <h3 className="font-semibold">{t("decisionsTitle")}</h3>
                <Bars bars={(Object.entries(decisions(kept)) as [keyof ReturnType<typeof decisions>, number][]).map(([key, value]) =>
                  bar(`decision:${key}`, t(`decisions.${key}`), value))} />
              </div>
            </div>
          )}
        </section>

        <section aria-labelledby="ahead" className={`${tile} min-[1100px]:col-span-12`}>
          <h2 id="ahead" className="text-h2">{t("ahead")}</h2>
          <div className="mt-3 grid gap-3 min-[701px]:grid-cols-3 min-[1100px]:grid-cols-4">
            {ahead(today, figures.dates).map(({ month, dates }) => (
              <div key={month} className="rounded-sm border border-border p-2">
                <h3 className="font-semibold">{monthName(month)}</h3>
                <p className="text-small text-muted">{t("monthCount", { count: dates.length })}</p>
                <ul>
                  {dates.map((each) => (
                    <li key={`${each.item_id}-${each.date}`}>
                      <Link href={`/${locale}/items/${each.item_id}`} className="flex min-h-11 items-center gap-2 text-small hover:bg-background">
                        <span className="whitespace-nowrap font-semibold tabular-nums">{day(each.date)}</span>
                        <span className="wrap-anywhere">
                          {name(each.item_id)}
                          {each.expected && `, ${t("expected")}`}
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </section>

        <section aria-labelledby="money" className={`${tile} min-[1100px]:col-span-12`}>
          <h2 id="money" className="text-h2">{t("money")}</h2>
          <ul className={`mt-2 ${pairs} min-[1100px]:*:basis-[calc(33.333%-0.5rem)]`}>
            {figure(t("perYear"), money(costs.yearly), "recurring")}
            {figure(t("perMonth"), money(costs.monthly), "recurring")}
            {figure(t("amounts30"), money(amounts.days30), "amounts30")}
            {figure(t("amounts90"), money(amounts.days90), "amounts90")}
            {figure(t("autoPart"), money(costs.auto))}
            {figure(t("stopped"), money(stopped(figures.items, currency)), "stopped")}
          </ul>
          {amounts.unknown > 0 && <p className="text-small text-muted">{t("unknownDue", { count: amounts.unknown })}</p>}
          {costs.unknown > 0 && <p className="text-small text-muted">{dashboard("unknownCost", { count: costs.unknown })}</p>}
          {costs.byCategory.length === 0 ? (
            <p className="mt-2 text-muted">{t("noMoney")}</p>
          ) : (
            <div className="mt-3 grid gap-x-8 gap-y-4 min-[1100px]:grid-cols-2">
              <div>
                <h3 className="font-semibold">{t("moneyByCategory")}</h3>
                <Bars bars={costs.byCategory.map((each) => ({
                  key: each.category, label: items(`categories.${each.category}`), value: each.total, text: money(each.total),
                  href: here({ category: each.category, list: "recurring" }),
                }))} />
              </div>
              <div>
                <h3 className="font-semibold">{t("largest")}</h3>
                <ul>
                  {costs.largest.map((item) => (
                    <li key={item.id} className="border-t border-border first:border-t-0">
                      <Link href={`/${locale}/items/${item.id}`} className="flex min-h-11 items-center justify-between gap-3 hover:bg-background">
                        <span className="wrap-anywhere">{item.name}</span>
                        <span className="tabular-nums">{money(item.yearly_cost!)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          )}
          <h3 id="spent" className="mt-4 font-semibold">{t("spentTitle")}</h3>
          <p className="text-small text-muted">{t("spentHint")}</p>
          {!spent ? (
            <p className="mt-2 text-muted">{t("spentFailed")}</p>
          ) : spent.months.length === 0 ? (
            <p className="mt-2 text-muted">{t("spentNone")}</p>
          ) : (
            <table aria-labelledby="spent" className="mt-2 w-full max-w-115 text-left">
              <thead>
                <tr className="text-small text-muted">
                  <th scope="col" className="py-2 font-normal">{t("month")}</th>
                  <th scope="col" className="py-2 text-right font-normal">{t("due")}</th>
                  <th scope="col" className="py-2 text-right font-normal">{t("paid")}</th>
                </tr>
              </thead>
              <tbody>
                {spent.months.map((each) => (
                  <tr key={each.month} className="border-t border-border">
                    <th scope="row" className="py-2 font-normal">{monthName(each.month)}</th>
                    {[each.due, each.paid].map((value, at) => (
                      <td key={at} className="py-2 text-right tabular-nums">{value === null ? "—" : money(value)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {spent && spent.unknown > 0 && <p className="text-small text-muted">{t("spentUnknown", { count: spent.unknown })}</p>}
        </section>
      </div>
    </>
  );
}
