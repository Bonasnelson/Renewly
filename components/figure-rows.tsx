import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import type { FigureItem } from "@/lib/dashboard/figures";
import { button, tile } from "./item-styles";

/** One row per item: name, category, cost, due date, distance and status. */
export function FigureRows({ locale, items, reminders }: { locale: string; items: FigureItem[]; reminders?: boolean }) {
  const t = useTranslations();
  const format = useFormatter();
  return (
    <ul>
      {items.map((item) => {
        // The amount of the date beside it, which after an introductory price is not today's price.
        const amount = item.due_cost === undefined ? item.cost : item.due_cost;
        return (
          <li key={item.id} className="border-t border-border first:mt-2">
            <Link href={`/${locale}/items/${item.id}`} className="grid min-h-13.5 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 py-1 hover:bg-background">
              <span className="wrap-anywhere">
                {item.name}
                <span className="block text-small text-muted">
                  {t(`items.categories.${item.category}`)}
                  {reminders && `, ${t("dashboard.reminderCount", { count: item.pending_reminders })}`}
                </span>
              </span>
              <span className="tabular-nums">{amount !== null && format.number(amount, { style: "currency", currency: item.currency })}</span>
              <span className="min-w-24 text-right font-semibold tabular-nums">
                {item.due_date && format.dateTime(new Date(item.due_date), { dateStyle: "medium", timeZone: "UTC" })}
                <span className={`block text-small font-normal ${item.status === "overdue" ? "text-warning" : "text-muted"}`}>
                  {item.status && item.days_left !== null
                    ? `${t(`dashboard.status.${item.status}`)}, ${item.days_left === 0 ? t("items.today") : item.days_left < 0 ? t("items.late", { days: -item.days_left }) : t("items.inDays", { days: item.days_left })}`
                    : item.state !== "active" && t(`dashboard.status.${item.state}`)}
                </span>
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** The list a figure or bar opens, above the figures. */
export function FigureList({ title, count, back, children }: { title: string; count: number; back: string; children: React.ReactNode }) {
  const t = useTranslations("dashboard");
  const format = useFormatter();
  return (
    <section aria-labelledby="figure-list" className={`${tile} mb-4`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="figure-list" className="text-h2">
          {title} <span className="tabular-nums">({format.number(count)})</span>
        </h2>
        <Link href={back} scroll={false} className={button}>{t("close")}</Link>
      </div>
      {children}
    </section>
  );
}
