import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell, leaveIfSignedIn } from "@/components/auth/auth-shell";

type Props = {
  params: Promise<{ locale: string }>;
};

export default async function ForgotPasswordPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  await leaveIfSignedIn(locale);

  return (
    <AuthShell locale={locale} page="forgot-password">
      <AuthForm kind="forgot" locale={locale} siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY} />
    </AuthShell>
  );
}
