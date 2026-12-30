import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getFormatter, getTranslations, setRequestLocale } from "next-intl/server";
import { LoadFailed } from "@/components/item-load-failed";
import { button, tile } from "@/components/item-styles";
import { listNotifications } from "@/lib/items/notifications";
import { readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";
import { markAllRead, openNotification } from "./actions";

type Props = { params: Promise<{ locale: string }> };

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("notifications.title")} - ${t("common.appName")}` };
}

export default async function NotificationsPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("notifications");
  const format = await getFormatter();
  const client = await createClient();
  if (!client) redirect(`/${locale}`);
  const read = await Promise.all([listNotifications(client), readProfile(client)]).catch(() => null);
  if (!read) return <LoadFailed href={`/${locale}/notifications`} />;
  const [entries, { timezone }] = read;

  return (
    <div className="max-w-160">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-lead min-[701px]:text-h1">{t("title")}</h1>
        {entries.some((entry) => !entry.read_at) && (
          <form action={markAllRead.bind(null, locale)}>
            <button type="submit" className={button}>{t("markAll")}</button>
          </form>
        )}
      </div>
      <section className={tile}>
        {entries.length === 0 ? (
          <p className="text-muted">{t("empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((entry) => (
              <li key={entry.id}>
                <form action={openNotification.bind(null, locale, entry.id, entry.item_id)}>
                  <button type="submit" className="flex min-h-14 w-full items-center gap-3 py-2 text-left">
                    <span aria-hidden="true" className={`size-2.5 shrink-0 rounded-full ${entry.read_at ? "" : "bg-accent"}`} />
                    <span className="min-w-0 wrap-anywhere">
                      <span className={`block ${entry.read_at ? "" : "font-bold"}`}>
                        {t(`kinds.${entry.kind}`, { name: entry.name })}
                        {!entry.read_at && <span className="sr-only">, {t("unread")}</span>}
                      </span>
                      <span className={`block text-small ${entry.kind === "overdue" ? "text-warning" : "text-muted"}`}>
                        {format.dateTime(new Date(entry.created_at), { dateStyle: "medium", timeStyle: "short", timeZone: timezone })}
                      </span>
                    </span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
