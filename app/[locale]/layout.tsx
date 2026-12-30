import type { Metadata } from "next";
import { Familjen_Grotesk } from "next/font/google";
import { notFound } from "next/navigation";
import { hasLocale, NextIntlClientProvider } from "next-intl";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { RegisterServiceWorker } from "@/components/register-service-worker";
import { routing } from "@/i18n/routing";
import "../globals.css";

// next/font downloads the font at build time and serves it from our own site.
const familjen = Familjen_Grotesk({ subsets: ["latin", "latin-ext"], variable: "--font-familjen" });

type Props = { children: React.ReactNode; params: Promise<{ locale: string }> };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export async function generateMetadata({ params }: Omit<Props, "children">): Promise<Metadata> {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  const t = await getTranslations({ locale, namespace: "common" });
  return { title: t("appName"), description: t("description") };
}

export default async function LocaleLayout({ children, params }: Props) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);

  return (
    <html lang={locale} className={familjen.variable}>
      <body className="min-h-dvh bg-background font-sans text-body text-text tabular-nums antialiased">
        <NextIntlClientProvider>{children}</NextIntlClientProvider>
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
