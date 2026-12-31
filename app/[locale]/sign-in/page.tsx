import { setRequestLocale } from "next-intl/server";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell, leaveIfSignedIn } from "@/components/auth/auth-shell";
import { returnPath } from "@/lib/auth/return-path";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ next?: string | string[]; mode?: string | string[]; link?: string | string[] }>;
};

export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { next: asked, mode, link } = await searchParams;
  const next = returnPath(asked);
  await leaveIfSignedIn(locale, next);
  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  return (
    <AuthShell locale={locale} page="sign-in" query={next ? `?next=${encodeURIComponent(next)}` : ""}>
      <AuthForm
        kind="signIn"
        locale={locale}
        next={next}
        expired={link === "expired"}
        google={clientId ? { clientId, mode: mode === "redirect" ? "redirect" : "popup" } : undefined}
        siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY}
      />
    </AuthShell>
  );
}
