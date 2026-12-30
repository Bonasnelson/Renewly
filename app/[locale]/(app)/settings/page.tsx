import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CalendarLink } from "@/components/calendar-link";
import { DeleteAccount } from "@/components/delete-account";
import { button, tile } from "@/components/item-styles";
import { KeepCopy } from "@/components/offline";
import { PushDevices } from "@/components/push-devices";
import { ReminderSets } from "@/components/reminder-sets";
import { SettingsForm } from "@/components/settings-form";
import { readNamedSets } from "@/lib/items/store";
import { readDevices } from "@/lib/push/devices";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ saved?: string }>;
};

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Pick<Props, "params">): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("settings.title")} - ${t("common.appName")}` };
}

export default async function SettingsPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("settings");
  const reports = await getTranslations("reports");

  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${locale}`);
  // Row rules give each user their own row only.
  const { data: profile } = await client.from("profiles").select(
    "language, timezone, theme, currency, reminder_time, reminder_days_documents, reminder_days_long, reminder_days_short",
  ).maybeSingle();
  // Push is shown only where its key is set.
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const devices = publicKey ? await readDevices(client).catch(() => null) : null;
  const feed = await client.from("feed_links").select("created_at").maybeSingle();
  const sets = await readNamedSets(client).catch(() => null);

  return (
    <>
      <h1 className="mb-5 text-lead min-[701px]:text-h1">{t("title")}</h1>
      {publicKey && profile && (
        <div className="mb-4">
          <PushDevices publicKey={publicKey} devices={devices} timezone={profile.timezone} />
        </div>
      )}
      {profile ? (
        <SettingsForm
          // A new language is a new page: the fields start from what was saved.
          key={locale}
          locale={locale}
          email={user.email ?? ""}
          profile={profile}
          justSaved={(await searchParams).saved !== undefined}
        />
      ) : (
        // No form with made-up values: Save would write them over the real ones.
        <section className="max-w-160 rounded-lg bg-surface p-4 min-[701px]:p-5">
          <p role="alert">{t("loadFailed")}</p>
          <a
            href={`/${locale}/settings`}
            className="mt-3 inline-flex min-h-11 items-center rounded-full border-[1.5px] border-control px-5 font-semibold"
          >
            {t("retry")}
          </a>
        </section>
      )}
      {profile && (
        <div className="mt-4">
          <ReminderSets sets={sets} />
        </div>
      )}
      {profile && (
        <div className="mt-4">
          <CalendarLink madeAt={feed.data?.created_at ?? null} loadFailed={Boolean(feed.error)} timezone={profile.timezone} />
        </div>
      )}
      {/* Also without a profile: a download must not depend on the rest of the page. */}
      <section className={`${tile} mt-4 max-w-160`}>
        <h2 className="text-h2">{t("data.title")}</h2>
        <p className="mt-1 text-muted">{t("data.intro")}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          {([["renewly.json", "data.json"], ["items.csv", "data.items"], ["dates.csv", "data.dates"]] as const).map(([file, label]) => (
            <a key={file} href={`/${locale}/settings/export/${file}`} download className={button}>
              {t(label)}
            </a>
          ))}
        </div>
      </section>
      <p className="mt-4">
        <Link href={`/${locale}/settings/activity`} className={button}>{reports("activity.title")}</Link>
      </p>
      <div className="mt-4">
        <KeepCopy />
      </div>
      <div className="mt-4">
        <DeleteAccount locale={locale} />
      </div>
    </>
  );
}
