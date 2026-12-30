import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OnboardingForm } from "@/components/onboarding-form";
import { createClient } from "@/lib/supabase/server";

type Props = { params: Promise<{ locale: string }> };

// The page shows one person's data: never built ahead or shared.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale });
  return { title: `${t("settings.onboarding.title")} - ${t("common.appName")}` };
}

export default async function OnboardingPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);

  const client = await createClient();
  if (!client || !(await client.auth.getUser()).data.user) redirect(`/${locale}`);
  const { data: profile } = await client.from("profiles").select(
    "language, timezone, theme, currency, reminder_time, reminder_days_documents, reminder_days_long, reminder_days_short",
  ).maybeSingle();
  // Nothing to suggest: every default already applies, so go on.
  if (!profile) redirect(`/${locale}/dashboard`);

  return <OnboardingForm key={locale} locale={locale} profile={profile} />;
}
