import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";
import { usedEmailLink } from "@/lib/auth/email";
import { createClient } from "@/lib/supabase/server";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token_hash?: string | string[] }>;
};

export default async function ResetPasswordPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token_hash } = await searchParams;
  const token = typeof token_hash === "string" ? token_hash : undefined;
  // Without a token: confirming leads here, already signed in, when the provider refused the password.
  const confirmed = !token && usedEmailLink((await (await createClient())?.auth.getClaims())?.data?.claims.amr);

  return (
    <AuthShell locale={locale} page="reset-password" query={token ? `?token_hash=${encodeURIComponent(token)}` : ""}>
      <AuthForm kind="reset" locale={locale} token={token} confirmed={confirmed} />
    </AuthShell>
  );
}
