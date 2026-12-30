import { getFormatter, getTranslations } from "next-intl/server";
import type { Item, ItemEvent } from "@/lib/items/store";
import { CorrectButton } from "./item-outcomes";

const outcomes = ["renewed", "cancelled", "no_action", "auto_renewed", "reactivated"];

/** Every change, newest first. Only the latest outcome can be corrected. */
export async function ItemHistory({ locale, item, events, timezone }: { locale: string; item: Item; events: ItemEvent[]; timezone: string }) {
  const t = await getTranslations("items");
  const format = await getFormatter();
  const latest = events.find((event) => outcomes.includes(event.type) && !event.corrected_at);
  const correctable = latest && latest.type !== "auto_renewed" && latest.type !== "reactivated" && item.state !== "archived" ? latest.id : null;
  const day = (value: string | null | undefined) =>
    value ? format.dateTime(new Date(value), { dateStyle: "medium", timeZone: "UTC" }) : "";
  const money = (value: number | null | undefined, currency?: string) =>
    value === null || value === undefined ? t("history.noCost") : format.number(value, { style: "currency", currency: currency ?? item.currency });

  return (
    <div>
      <h2 className="text-h2">{t("history.title")}</h2>
      <ol>
        {events.map(({ id, type, details, at, corrected_at }) => (
          <li key={id} className="flex min-h-11 flex-wrap items-center justify-between gap-2 border-t border-border py-2">
            <div>
              <p>
                {type === "cost_changed"
                  ? t("history.cost_changed", { from: money(details.from as number | null, details.currency), to: money(details.to as number | null, details.currency) })
                  : type === "date_changed"
                    ? t("history.date_changed", { from: day(details.from as string), to: day(details.to as string) })
                    : t(`history.${type}`, { date: day(details.due_date) })}
                {corrected_at && <span className="text-muted"> {t("history.wasCorrected")}</span>}
              </p>
              <p className="text-small text-muted">{format.dateTime(new Date(at), { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}</p>
            </div>
            {id === correctable && <CorrectButton locale={locale} id={item.id} version={item.version} />}
          </li>
        ))}
      </ol>
    </div>
  );
}
