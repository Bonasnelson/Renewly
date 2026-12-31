import { Archivo, Instrument_Serif } from "next/font/google";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { homePath } from "@/lib/auth/landing";
import { createClient } from "@/lib/supabase/server";
import "@/app/[locale]/landing.css";
import "./auth.css";

const archivo = Archivo({ subsets: ["latin", "latin-ext"], variable: "--font-archivo" });
const serif = Instrument_Serif({ subsets: ["latin", "latin-ext"], weight: "400", style: "italic", variable: "--font-italic" });

/** Sends someone already signed in to their own pages. */
export async function leaveIfSignedIn(locale: string, next?: string) {
  const supabase = await createClient();
  if (!supabase || !(await supabase.auth.getClaims()).data) return;
  const { data } = await supabase.from("profiles").select("language, saved_at").maybeSingle();
  redirect(next ?? homePath(data, locale));
}

/** The frame of the signed-out screens: the landing page's look, with one card for the form. */
export async function AuthShell({ locale, page, query = "", children }: { locale: string; page: string; query?: string; children: ReactNode }) {
  const [t, sample, common] = await Promise.all([getTranslations("auth"), getTranslations("sign-in"), getTranslations("common")]);
  const other = locale === "fr" ? "en" : "fr";
  const card = (key: "car" | "passport", days: number, side: string) => (
    <div className={`side ${side}`} aria-hidden="true">
      <span>{sample(`example.${key}`)}</span>
      <span>{sample("example.days", { count: days })}</span>
    </div>
  );

  return (
    <div className={`landing auth ${archivo.variable} ${serif.variable}`}>
      <div aria-hidden className="glows" />
      <div aria-hidden className="lines" />
      <div aria-hidden className="watermark" data-word={common("appName")} />
      <header className="wrap top">
        <a href={`/${locale}`} className="logo">
          {common("appName")}
        </a>
        <a href={`/${other}/${page}${query}`} hrefLang={other} lang={other} className="btn ghost">
          {t("otherLanguage")}
        </a>
      </header>
      <main className="deck">
        {card("car", 14, "one")}
        {card("passport", 121, "two")}
        <div className="panel">{children}</div>
        <p className="back">
          <a href={`/${locale}`}>{t("home")}</a>
        </p>
      </main>
    </div>
  );
}
