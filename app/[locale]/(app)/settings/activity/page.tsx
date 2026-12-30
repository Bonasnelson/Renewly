import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { LoadFailed } from "@/components/item-load-failed";
import { button, tile } from "@/components/item-styles";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("reports.activity.title")} - ${t("common.appName")}` };
}

export default async function ActivityPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("reports.activity");
  const format = await getFormatter();

  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${locale}`);
  // Row rules give each user their own rows only.
  const [profile, events] = await Promise.all([
    readProfile(client).catch(() => null),
    client.from("account_events").select("id, kind, device, at").order("id", { ascending: false }).limit(200),
  ]);
  if (!profile || events.error) return <LoadFailed href={`/${locale}/settings/activity`} />;

  return (
    <>
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        <Link href={`/${locale}/settings`} className={button}>{t("back")}</Link>
      </div>
      <section className={`${tile} max-w-160`}>
        <p className="text-muted">{t("about")}</p>
        {events.data.length === 0 && <p className="mt-3">{t("empty")}</p>}
        <ul className="mt-3">
          {events.data.map((event) => (
            <li key={event.id} className="flex flex-wrap justify-between gap-x-4 border-t border-border py-2">
              <span className="wrap-anywhere">
                {t(`kinds.${event.kind}`)}
                {event.device && <span className="text-muted">{`, ${event.device}`}</span>}
              </span>
              <time dateTime={event.at}>{format.dateTime(new Date(event.at), { dateStyle: "medium", timeStyle: "short", timeZone: profile.timezone })}</time>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
