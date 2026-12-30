import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { LoadFailed } from "@/components/item-load-failed";
import { button, tile } from "@/components/item-styles";
import { PlanCompare, Simulator } from "@/components/savings-tools";
import { todayIn } from "@/lib/items/items";
import { readProfile, type Item } from "@/lib/items/store";
import { overlaps, planner } from "@/lib/savings/savings";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("savings.title")} - ${t("common.appName")}` };
}

export default async function SavingsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("savings");
  const format = await getFormatter();

  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${locale}`);
  // Self-renewing items move on first, as on the other screens.
  await client.rpc("renew_due_items");
  const [profile, read] = await Promise.all([
    readProfile(client).catch(() => null),
    client.from("item_list").select("*").eq("state", "active").order("name"),
  ]);
  const heading = (
    <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
      <Link href={`/${locale}/analytics`} className={button}>{t("back")}</Link>
    </div>
  );
  if (!profile || read.error) return <>{heading}<LoadFailed href={`/${locale}/analytics/savings`} /></>;

  const items = read.data as Item[];
  const today = todayIn(profile.timezone);
  const day = (date: string) => format.dateTime(new Date(`${date}T00:00:00Z`), { timeZone: "UTC", dateStyle: "medium" });
  const pairs = overlaps(items);
  const plan = planner(items);
  const link = (item: Item) => (
    <Link href={`/${locale}/items/${item.id}`} className="inline-flex min-h-11 items-center font-semibold underline">{item.name}</Link>
  );

  return (
    <>
      {heading}
      <div className="grid items-start gap-4 min-[701px]:grid-cols-2">
        {/* Only what the sums need is sent to the browser. */}
        <Simulator
          items={items.map(({ id, name, cost, currency, recurrence_unit, recurrence_interval }) => ({ id, name, cost, currency, recurrence_unit, recurrence_interval }))}
        />
        <PlanCompare currency={profile.currency} />

        <section aria-labelledby="overlap" className={tile}>
          <h2 id="overlap" className="text-title font-semibold">{t("overlap.title")}</h2>
          <p className="mt-1 text-muted">{pairs.length ? t("overlap.about") : t("overlap.empty")}</p>
          <ul className="mt-3 flex flex-col">
            {pairs.map(({ first, second, why }) => (
              <li key={`${first.id} ${second.id}`} className="border-t border-border py-2">
                <span className="flex flex-wrap gap-x-4">{link(first)}{link(second)}</span>
                <span className="block text-small text-muted">{t(`overlap.${why}`)}</span>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="planner" className={tile}>
          <h2 id="planner" className="text-title font-semibold">{t("planner.title")}</h2>
          <p className="mt-1 text-muted">{plan.length ? t("planner.about") : t("planner.empty")}</p>
          <ul className="mt-3 flex flex-col">
            {plan.map((item) => (
              <li key={item.id} className="border-t border-border py-2">
                {link(item)}
                <p className={item.cancel_by < today ? "text-warning" : undefined}>
                  {t(item.cancel_by < today ? "planner.passed" : "planner.cancelBy", { date: day(item.cancel_by) })}
                </p>
                <p className="text-small text-muted">
                  {[item.provider, item.notice_days !== null && t("planner.notice", { days: item.notice_days })].filter(Boolean).join(" · ")}
                </p>
                {item.cancel_steps && <p className="text-small break-words whitespace-pre-line">{item.cancel_steps}</p>}
                {/* A stored address is only followed when it is a web address. */}
                {item.cancel_url && /^https?:\/\//.test(item.cancel_url) && (
                  <a href={item.cancel_url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">
                    {t("planner.link")}
                  </a>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </>
  );
}
