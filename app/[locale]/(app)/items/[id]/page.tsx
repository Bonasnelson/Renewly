import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ItemActions } from "@/components/item-actions";
import { ItemList } from "@/components/item-list";
import { LoadFailed } from "@/components/item-load-failed";
import { button, tile } from "@/components/item-styles";
import { daysBetween, filterQuery, parseFilters, todayIn } from "@/lib/items/items";
import { readItem, readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string; id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  // Not the item's name: it would stay in the browser's history.
  return { title: `${t("items.title")} - ${t("common.appName")}` };
}

/** The item's panel: beside the list on wide screens, a page of its own on narrow ones. */
export default async function ItemPage({ params, searchParams }: Props) {
  const { locale, id } = await params;
  setRequestLocale(locale);
  const filters = parseFilters(await searchParams);

  return (
    <div className="min-[1100px]:grid min-[1100px]:grid-cols-[minmax(0,1fr)_420px] min-[1100px]:items-start min-[1100px]:gap-4">
      <div className="max-[1099px]:hidden">
        <ItemList key={JSON.stringify(filters)} locale={locale} filters={filters} selected={id} />
      </div>
      <Panel locale={locale} id={id} back={`/${locale}/items${filterQuery(filters)}`} />
    </div>
  );
}

async function Panel({ locale, id, back }: { locale: string; id: string; back: string }) {
  const t = await getTranslations("items");
  const format = await getFormatter();
  const client = await createClient();
  const read =
    client && (await Promise.all([readItem(client, id), readProfile(client)]).catch(() => null));
  if (!read) return <LoadFailed href={`/${locale}/items/${id}`} />;
  const [details, profile] = read;
  if (!details) {
    return (
      <section className={tile}>
        <h1 className="text-h2">{t("gone")}</h1>
        <Link href={back} className={`${button} mt-3`}>{t("back")}</Link>
      </section>
    );
  }

  const { item, reminders } = details;
  const days = daysBetween(todayIn(profile.timezone), item.due_date);
  const date = (value: string, style: "long" | "medium") =>
    format.dateTime(new Date(value), { dateStyle: style, timeZone: "UTC" });
  const facts = [
    t(`types.${item.due_type}`),
    item.state !== "active" ? t(item.state) : days === 0 ? t("today") : days < 0 ? t("late", { days: -days }) : t("inDays", { days }),
    item.cost !== null && format.number(item.cost, { style: "currency", currency: item.currency }),
    item.auto_renew && t("autoRenews"),
  ].filter(Boolean);

  return (
    <section className={`${tile} flex flex-col gap-4 wrap-anywhere`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lead">{item.name}</h1>
          <p className="text-muted">{t(`categories.${item.category}`)}</p>
        </div>
        <Link href={back} className={button}>{t("close")}</Link>
      </div>
      <div>
        <p className="flex items-center gap-3 text-h1">
          <span aria-hidden="true" className="h-8 w-0.5 rounded-mark bg-accent" />
          {date(item.due_date, "long")}
        </p>
        <p className={item.status === "overdue" ? "text-warning" : "text-muted"}>{facts.join(", ")}</p>
      </div>
      {item.description && <p>{item.description}</p>}
      {item.notes && <p className="whitespace-pre-line">{item.notes}</p>}
      <ItemActions key={item.version} locale={locale} id={item.id} version={item.version} name={item.name} archived={item.state === "archived"} />
      {item.state === "active" && (
        <div>
          <h2 className="text-h2">{t("reminders")}</h2>
          {reminders.length === 0 && <p className="text-muted">{t("noReminders")}</p>}
          <ul>
            {reminders.map((reminder, index) => (
              <li key={index} className="flex min-h-11 items-center gap-3 border-t border-border">
                <span aria-hidden="true" className="size-2.5 rounded-full bg-accent" />
                {date(reminder.remind_on, "medium")}, {reminder.remind_at.slice(0, 5)}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
