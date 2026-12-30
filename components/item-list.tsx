import Link from "next/link";
import { getFormatter, getTranslations } from "next-intl/server";
import { categories, daysBetween, dueTypes, filterQuery, pageSize, sorts, statuses, todayIn, type Filters } from "@/lib/items/items";
import { listItems, readNamedSets, readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";
import { button, field, primary, tile } from "./item-styles";
import { BulkList } from "./item-bulk";
import { LoadFailed } from "./item-load-failed";
import { Select } from "./item-select";

/** The filters and one page of rows. The filters live in the address. */
export async function ItemList({ locale, filters, selected }: { locale: string; filters: Filters; selected?: string }) {
  const t = await getTranslations("items");
  const format = await getFormatter();
  const client = await createClient();
  const read = client && (await Promise.all([listItems(client, filters), readProfile(client)]).catch(() => null));
  if (!read) return <LoadFailed href={`/${locale}/items${filterQuery(filters)}`} />;
  const [{ items, total }, { timezone }] = read;
  const today = todayIn(timezone);
  // Ticking is for the list page, not for the narrow list beside an open item.
  const sets = selected === undefined ? await readNamedSets(client!).catch(() => []) : [];
  const filtered = Boolean(filters.q || filters.category || filters.type || filters.status);
  const page = (number: number) => `/${locale}/items${filterQuery({ ...filters, page: number })}`;

  const rows = items.map((item) => {
    const days = daysBetween(today, item.due_date);
    const link = (
      <Link
        href={`/${locale}/items/${item.id}${filterQuery(filters)}`}
        aria-current={item.id === selected ? "true" : undefined}
        className="flex min-h-13.5 min-w-0 grow flex-wrap items-center gap-x-2 py-1 hover:bg-background aria-[current=true]:bg-background"
      >
        <span className="min-w-0 grow basis-20 wrap-anywhere">
          {item.name}
          <span className="block text-small text-muted">
            {t(`categories.${item.category}`)}
            {item.state !== "active" && `, ${t(item.state).toLowerCase()}`}
            {item.cancel_requested_at && `, ${t("cancelPending").toLowerCase()}`}
          </span>
        </span>
        <span>{item.cost !== null && format.number(item.cost, { style: "currency", currency: item.currency })}</span>
        <span className="ml-auto min-w-24 text-right font-semibold">
          {format.dateTime(new Date(item.due_date), { dateStyle: "medium", timeZone: "UTC" })}
          {item.state === "active" && (
            <span className={`block text-small font-normal ${item.status === "overdue" ? "text-warning" : "text-muted"}`}>
              {days === 0 ? t("today") : days < 0 ? t("late", { days: -days }) : t("inDays", { days })}
            </span>
          )}
        </span>
      </Link>
    );
    return { id: item.id, version: item.version, name: item.name, link };
  });

  return (
    <>
      <form action={`/${locale}/items`} className="mb-4 flex flex-wrap items-end gap-2">
        <label className="flex grow basis-52 flex-col gap-1">
          {t("search")}
          <input type="search" name="q" defaultValue={filters.q} maxLength={120} className={field} />
        </label>
        <Select label={t("category")} name="category" defaultValue={filters.category}>
          <option value="">{t("allCategories")}</option>
          {categories.map((value) => (
            <option key={value} value={value}>{t(`categories.${value}`)}</option>
          ))}
        </Select>
        <Select label={t("dueType")} name="type" defaultValue={filters.type}>
          <option value="">{t("allTypes")}</option>
          {dueTypes.map((value) => (
            <option key={value} value={value}>{t(`types.${value}`)}</option>
          ))}
        </Select>
        <Select label={t("status")} name="status" defaultValue={filters.status}>
          <option value="">{t("statuses.all")}</option>
          {statuses.map((value) => (
            <option key={value} value={value}>{t(`statuses.${value}`)}</option>
          ))}
        </Select>
        <Select label={t("sort")} name="sort" defaultValue={filters.sort}>
          {sorts.map((value) => (
            <option key={value} value={value}>{t(`sorts.${value}`)}</option>
          ))}
        </Select>
        <button type="submit" className={button}>{t("apply")}</button>
      </form>

      <section className={tile}>
        <p className="text-muted">{t("count", { count: total })}</p>
        {items.length === 0 && (
          <div className="mt-2 flex flex-col items-start gap-3">
            <p>{t(filtered ? "noMatch" : "empty")}</p>
            <Link href={filtered ? `/${locale}/items` : `/${locale}/items/new`} className={filtered ? button : primary}>
              {t(filtered ? "clear" : "add")}
            </Link>
          </div>
        )}
        {selected === undefined ? (
          <BulkList locale={locale} rows={rows} sets={sets} />
        ) : (
          <ul>
            {rows.map((row) => (
              <li key={row.id} className="flex border-t border-border first:mt-2">{row.link}</li>
            ))}
          </ul>
        )}
        {total > pageSize && (
          <p className="mt-3 flex justify-between gap-2">
            {filters.page > 1 ? <Link href={page(filters.page - 1)} className={button}>{t("previous")}</Link> : <span />}
            {filters.page * pageSize < total && <Link href={page(filters.page + 1)} className={button}>{t("next")}</Link>}
          </p>
        )}
      </section>
    </>
  );
}
