import type { Metadata } from "next";
import Link from "next/link";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { ItemActions } from "@/components/item-actions";
import { ItemHistory } from "@/components/item-history";
import { ItemOutcomes } from "@/components/item-outcomes";
import { ItemReminders } from "@/components/item-reminders";
import { ItemChecklist } from "@/components/item-checklist";
import { ItemFiles } from "@/components/item-files";
import { ItemList } from "@/components/item-list";
import { ItemMoney } from "@/components/item-money";
import { LoadFailed } from "@/components/item-load-failed";
import { PushOffer } from "@/components/push-offer";
import { button, tile } from "@/components/item-styles";
import { CategoryMark } from "@/components/category-mark";
import { readDocuments } from "@/lib/documents/store";
import { riskLevel } from "@/lib/dashboard/priorities";
import { readCustom, readValues } from "@/lib/items/custom";
import { daysBetween, filterQuery, parseFilters, todayIn } from "@/lib/items/items";
import { readMoney } from "@/lib/items/money";
import { readChecklist } from "@/lib/items/rules";
import { readHistory, readItem, readProfile, suggestNextDate } from "@/lib/items/store";
import type { Item } from "@/lib/items/store";
import { offerPush } from "@/lib/push/devices";
import { createClient } from "@/lib/supabase/server";

/** What the database needs to suggest the date after this one. */
const itemDates = (item: Item) => ({
  p_due_date: item.due_date,
  p_recurrence_unit: item.recurrence_unit,
  p_recurrence_interval: item.recurrence_interval,
});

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

function Fact({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-small text-muted">{name}</dt>
      <dd>{children}</dd>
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
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const extra = await Promise.all([
    readHistory(client, id),
    item.state === "active" && item.recurrence_unit ? suggestNextDate(client, itemDates(item)) : null,
    publicKey && item.state === "active" && reminders.length ? offerPush(client).catch(() => false) : false,
  ]).catch(() => null);
  if (!extra) return <LoadFailed href={`/${locale}/items/${id}`} />;
  const [events, suggested, offer] = extra;
  // Apart from the rest: the item stays usable when these cannot be read.
  const money = await readMoney(client, id).catch(() => null);
  const checklist = await readChecklist(client, id).catch(() => null);
  // Null also before the files have their tables: the section is then not there.
  const documents = await readDocuments(client, id).catch(() => null);
  const custom = await Promise.all([readCustom(client), readValues(client, id)]).catch(() => null);
  const days = daysBetween(todayIn(profile.timezone), item.due_date);
  const date = (value: string, style: "long" | "medium") =>
    format.dateTime(new Date(value), { dateStyle: style, timeZone: "UTC" });
  const facts = [
    t(`types.${item.due_type}`),
    item.state !== "active" ? t(item.state) : days === 0 ? t("today") : days < 0 ? t("late", { days: -days }) : t("inDays", { days }),
    item.cost !== null && format.number(item.cost, { style: "currency", currency: item.currency }),
    item.auto_renew && t("autoRenews"),
    item.free_trial && t("freeTrial"),
    item.cancel_requested_at && t("cancelPending"),
  ].filter(Boolean);
  const risk = riskLevel(
    { ...item, days_left: days, pending_reminders: reminders.filter((each) => each.status === "pending").length },
    item.risk_override,
  );
  const own = custom?.[0].categories.find((one) => one.id === item.custom_category_id);
  const fields = custom ? custom[0].fields.filter((one) => custom[1][one.id] !== undefined) : [];
  const shown = (type: string, value: string) =>
    type === "boolean" ? t(value === "true" ? "more.yes" : "more.no") : type === "date" ? date(value, "medium") : value;

  return (
    <section className={`${tile} flex flex-col gap-4 wrap-anywhere`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-lead">{item.name}</h1>
          <p className="text-muted">{t(`categories.${item.category}`)}</p>
          {own && <CategoryMark category={own} />}
        </div>
        <Link href={back} className={`${button} shrink-0`}>{t("close")}</Link>
      </div>
      <div>
        <p className="flex items-center gap-3 text-h1">
          <span aria-hidden="true" className="h-8 w-0.5 rounded-mark bg-accent" />
          {date(item.due_date, "long")}
        </p>
        <p className={item.status === "overdue" ? "text-warning" : "text-muted"}>{facts.join(", ")}</p>
      </div>
      {(item.cancel_by && item.state === "active") || item.contract_end || item.intro_ends ? (
        <ul>
          {item.cancel_by && item.state === "active" && <li className="font-semibold">{t("cancelBy", { date: date(item.cancel_by, "long") })}</li>}
          {item.contract_end && <li>{t("contractEnds", { date: date(item.contract_end, "long") })}</li>}
          {item.intro_ends && item.price_after !== null && (
            <li>{t("thenPrice", { price: format.number(item.price_after, { style: "currency", currency: item.currency }), date: date(item.intro_ends, "long") })}</li>
          )}
        </ul>
      ) : null}
      {risk && (
        <div>
          <p className={risk.level === "high" ? "font-semibold text-warning" : "font-semibold"}>
            {t("risk.label", { level: t(`risk.${risk.level}`) })}
            {risk.reasons.length > 0 && <span className="font-normal text-muted"> ({risk.reasons.map((reason) => t(`risk.${reason}`)).join(", ")})</span>}
          </p>
          <details>
            <summary className="min-h-11 cursor-pointer py-2.5 text-small text-muted">{t("risk.how")}</summary>
            <p className="text-small text-muted">{t("risk.rule")}</p>
          </details>
        </div>
      )}
      {item.provider || item.cancel_steps || item.cancel_url || fields.length > 0 ? (
        <dl className="flex flex-col gap-2">
          {item.provider && <Fact name={t("more.provider")}>{item.provider}</Fact>}
          {item.cancel_steps && <Fact name={t("more.cancelSteps")}><span className="whitespace-pre-line">{item.cancel_steps}</span></Fact>}
          {item.cancel_url && /^https?:\/\//.test(item.cancel_url) && (
            <Fact name={t("more.cancelUrl")}>
              <a href={item.cancel_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">{t("more.openCancel")}</a>
            </Fact>
          )}
          {fields.map((one) => <Fact key={one.id} name={one.name}>{shown(one.type, custom![1][one.id])}</Fact>)}
        </dl>
      ) : null}
      {item.description && <p>{item.description}</p>}
      {item.notes && <p className="whitespace-pre-line">{item.notes}</p>}
      {offer && <PushOffer publicKey={publicKey!} />}
      <ItemOutcomes
        locale={locale}
        item={item}
        suggested={suggested}
        pending={item.state === "active" ? reminders.length : 0}
        today={todayIn(profile.timezone)}
      />
      <ItemActions key={item.version} locale={locale} id={item.id} version={item.version} name={item.name} archived={item.state === "archived"} />
      {item.state === "active" && (
        <ItemReminders key={`reminders-${item.version}`} locale={locale} item={item} reminders={reminders} today={todayIn(profile.timezone)} />
      )}
      {item.state === "active" && (
        // A plain link: the answer is a file, not a page.
        <a href={`/${locale}/items/${id}/calendar.ics`} download className={`${button} self-start`}>
          {t("downloadCalendar")}
        </a>
      )}
      {money ? (
        <ItemMoney key={`money-${item.id}`} locale={locale} itemId={item.id} cost={item.cost} money={money} today={todayIn(profile.timezone)} />
      ) : (
        <p className="text-muted">{t("money.failed")}</p>
      )}
      {/* Nothing is offered when the steps cannot be read: an empty list would invite doubles. */}
      {checklist && <ItemChecklist key={`checklist-${item.id}`} itemId={item.id} list={checklist} />}
      {documents && <ItemFiles key={`files-${item.id}`} locale={locale} itemId={item.id} {...documents} />}
      <ItemHistory locale={locale} item={item} events={events} timezone={profile.timezone} />
    </section>
  );
}
