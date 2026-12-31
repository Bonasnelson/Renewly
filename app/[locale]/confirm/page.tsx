import { setRequestLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { AuthForm } from "@/components/auth/auth-form";
import { AuthShell } from "@/components/auth/auth-shell";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ token_hash?: string | string[] }>;
};

export default async function ConfirmPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { token_hash } = await searchParams;
  const token = typeof token_hash === "string" ? token_hash : undefined;
  if (!token) redirect(`/${locale}/sign-in?link=expired`);

  return (
    <AuthShell locale={locale} page="confirm" query={token ? `?token_hash=${encodeURIComponent(token)}` : ""}>
      <AuthForm kind="confirm" locale={locale} token={token} />
    </AuthShell>
  );
}
