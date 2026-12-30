import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fragment, type CSSProperties } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { MagneticLink } from "@/components/magnetic-link";
import { ForgetCopy } from "@/components/offline";
import { homePath } from "@/lib/auth/landing";
import { returnPath } from "@/lib/auth/return-path";
import { createClient } from "@/lib/supabase/server";
import { signInMessages } from "@/lib/supabase/sign-in";
import "./landing.css";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ signin?: string | string[]; mode?: string | string[]; next?: string | string[]; account?: string | string[] }>;
};

// Made-up examples: where the reminder and the due date sit, in percent.
const examples = [
  ["homeInsurance", 20, 70],
  ["passport", 42, 90],
  ["phonePlan", 8, 30],
] as const;

const steps = ["add", "remind", "decide"] as const;
const stats = ["price", "bank", "languages", "ahead"] as const;
const questions = ["free", "bank", "cancel", "google", "data"] as const;
const categories = ["subscriptions", "insurance", "warranties", "personal_documents", "vehicle_documents", "memberships"] as const;
const things = ["homeInsurance", "lease", "internet", "driversLicence", "registration", "carWarranty", "parkingPermit", "roadside"] as const;

// How many of the twelve columns each tile takes, and the drawing above its text.
const features = [
  ["reminders", "min-[900px]:col-span-7"],
  ["calendar", "min-[900px]:col-span-5"],
  ["costs", "min-[900px]:col-span-5"],
  ["savings", "min-[900px]:col-span-7"],
  ["import", "min-[900px]:col-span-6"],
  ["offline", "min-[900px]:col-span-6"],
] as const;

const reminderMark = "inline-block size-3.5 rounded-full border-[3px] border-accent bg-surface";
const dueMark = "inline-block h-[18px] w-[7px] rounded-mark bg-accent";
const pill = "inline-flex h-11 items-center rounded-full px-5 font-semibold";

/** The place of one piece in a staggered group, read by landing.css. */
const order = (i: number) => ({ "--i": i }) as CSSProperties;

/** Decoration only: what each feature looks like, with no words to translate. */
function Art({ name }: { name: (typeof features)[number][0] }) {
  if (name === "reminders")
    return (
      <div aria-hidden className="grid gap-2">
        {[90, 72, 54].map((width, i) => (
          <div key={width} className="reveal flex h-12 items-center gap-3 rounded-md bg-background px-4" style={{ width: `${width}%`, ...order(i) }}>
            <span className={reminderMark} />
            <span className="h-2 flex-1 rounded-full bg-accent-soft" />
            <span className={dueMark} />
          </div>
        ))}
      </div>
    );
  if (name === "calendar")
    return (
      <div aria-hidden className="grid grid-cols-7 gap-1">
        {Array.from({ length: 21 }, (_, day) => (
          <span key={day} className="relative grid h-9 place-items-center rounded-sm bg-background">
            {day === 17 && <span className={dueMark} />}
            {day === 11 && <span className={`${reminderMark} move-day`} />}
          </span>
        ))}
      </div>
    );
  if (name === "costs" || name === "savings") {
    const heights = name === "costs" ? [35, 55, 40, 70, 45, 90, 60, 75, 50, 100, 65, 80] : [100, 100, 100, 62, 62, 62];
    return (
      <div aria-hidden className="flex h-28 items-end gap-1.5">
        {heights.map((height, i) => (
          <span key={i} className={`grow flex-1 rounded-sm ${i % 3 === 0 ? "bg-accent" : "bg-accent-soft"}`} style={{ height: `${height}%`, ...order(i) }} />
        ))}
      </div>
    );
  }
  return (
    <div aria-hidden className="flex h-16 items-center gap-3">
      {[0, 1, 2].map((i) => (
        <span key={i} className="reveal flex h-full flex-1 items-center justify-center gap-2 rounded-md bg-background" style={order(i)}>
          <span className={name === "import" ? dueMark : reminderMark} />
          <span className="h-2 w-1/3 rounded-full bg-accent-soft" />
        </span>
      ))}
    </div>
  );
}

export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { signin, mode, next: asked, account } = await searchParams;
  const [t, common, items] = await Promise.all([
    getTranslations("sign-in"),
    getTranslations("common"),
    getTranslations("items"),
  ]);
  const other = locale === "fr" ? "en" : "fr";
  const tracked = [...categories.map((key) => items(`categories.${key}`)), ...things.map((key) => items(`templates.names.${key}`))];

  const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const supabase = await createClient();
  const message = signInMessages.find((known) => known === signin);
  const next = returnPath(asked);

  // Already signed in: there is nothing to do here.
  if (supabase && (await supabase.auth.getClaims()).data) {
    const { data } = await supabase.from("profiles").select("language, saved_at").maybeSingle();
    redirect(next ?? homePath(data, locale));
  }

  return (
    <div className="landing mx-auto max-w-[1200px] px-3 pb-6 sm:px-4">
      <ForgetCopy />
      <span aria-hidden className="progress" />
      <header className="sticky top-2 z-20 mt-2 flex items-center justify-between gap-2 rounded-full border border-border bg-surface/90 py-1.5 pr-1.5 pl-4 backdrop-blur">
        <a href={`/${locale}`} className="flex min-h-11 items-center gap-2 text-h2">
          <span aria-hidden className={dueMark} />
          {common("appName")}
        </a>
        <nav aria-label={t("nav.label")} className="hidden items-center gap-1 min-[900px]:flex">
          {(["features", "how", "questions"] as const).map((part) => (
            <a key={part} href={`#${part}`} className={`${pill} hover:bg-background`}>
              {t(`nav.${part}`)}
            </a>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <a href={`/${other}`} lang={other} hrefLang={other} className={`${pill} border-[1.5px] border-control whitespace-nowrap max-[420px]:px-3 max-[360px]:text-small`}>
            {common("switchLanguage")}
          </a>
          <a href="#sign-in" className={`${pill} bg-text text-background whitespace-nowrap max-[420px]:px-3 max-[360px]:text-small`}>
            {t("nav.signIn")}
          </a>
        </div>
      </header>

      <main className="grid grid-cols-[minmax(0,1fr)] gap-20 pt-3 min-[900px]:gap-28">
        <section className="on-green grid items-center gap-8 rounded-lg p-4 py-8 min-[900px]:grid-cols-[1.1fr_0.9fr] min-[900px]:p-12">
          <div>
            <h1 className="display">
              {t("title")
                .split(" ")
                .map((word, i) => (
                  <Fragment key={i}>
                    {i > 0 && " "}
                    <span className="word">
                      <span style={order(i)}>{word}</span>
                    </span>
                  </Fragment>
                ))}
            </h1>
            <p className="mt-4 max-w-[46ch] text-h2 font-normal opacity-90">{t("intro")}</p>
            <div id="sign-in" className="card mt-6 max-w-[440px] rounded-lg bg-surface p-5 text-text">
              {account === "deleted" && (
                <p role="status" className="font-semibold">
                  {t("deleted")}
                </p>
              )}
              {message && (
                <p role="alert" className="text-small font-semibold text-warning">
                  {t(`errors.${message}`)}
                </p>
              )}
              {clientId && supabase ? (
                <GoogleSignIn
                  clientId={clientId}
                  locale={locale}
                  mode={mode === "redirect" ? "redirect" : "popup"}
                  next={next}
                />
              ) : (
                <p role="status" className="text-muted">
                  {t("notSetUp")}
                </p>
              )}
              <p className="mt-3 text-small text-muted">
                {t.rich("notice", {
                  policy: (text) => (
                    <a href={`/${locale}/privacy`} className="text-accent underline">
                      {text}
                    </a>
                  ),
                })}
              </p>
            </div>
          </div>

          <div className="parallax grid gap-3">
            <div className="card rounded-lg bg-surface p-5 text-text">
              <p className="text-small text-muted">{t("preview.note")}</p>
              <h2 className="mt-1 mb-3 text-h2">{t("example.title")}</h2>
              {examples.map(([name, reminder, due], i) => (
                <div key={name} className="grid min-h-11 grid-cols-[minmax(0,132px)_1fr] items-center gap-2" style={order(i)}>
                  <span className="text-small">{t(`example.${name}`)}</span>
                  <span aria-hidden className="relative h-11 border-l border-border">
                    <span className="draw absolute top-[21px] h-0.5 bg-accent-soft" style={{ left: `${reminder}%`, width: `${due - reminder}%` }} />
                    <span className={`${reminderMark} slide absolute top-[15px] -ml-[7px]`} style={{ left: `${reminder}%` }} />
                    <span className={`${dueMark} pop absolute top-[13px]`} style={{ left: `${due}%` }} />
                  </span>
                </div>
              ))}
              <p className="mt-3 flex flex-wrap gap-4 text-small text-muted">
                <span className="flex items-center gap-2">
                  <span aria-hidden className={dueMark} />
                  {t("example.dueKey")}
                </span>
                <span className="flex items-center gap-2">
                  <span aria-hidden className={reminderMark} />
                  {t("example.reminderKey")}
                </span>
              </p>
            </div>
            <div className="card pop ml-auto flex max-w-[340px] items-start gap-3 rounded-lg bg-surface p-4 text-text" style={order(3)}>
              <span aria-hidden className={`${reminderMark} mt-1 shrink-0`} />
              <p>
                <strong className="block">{t("preview.toast")}</strong>
                <span className="text-small text-muted">{t("preview.toastBody")}</span>
              </p>
            </div>
          </div>
        </section>

        <section aria-label={t("strip")} className="-mt-12 grid grid-cols-[minmax(0,1fr)] gap-2 overflow-clip min-[900px]:-mt-16">
          {[tracked.slice(0, 7), tracked.slice(7)].map((row, line) => (
            <ul key={line} className={`strip flex flex-wrap justify-center gap-2 ${line ? "strip-back" : ""}`}>
              {row.map((name) => (
                <li key={name} className="flex items-center gap-3 rounded-full bg-surface px-6 py-3 text-h2">
                  <span aria-hidden className={line ? reminderMark : dueMark} />
                  {name}
                </li>
              ))}
            </ul>
          ))}
        </section>

        <ul className="grid grid-cols-2 gap-3 min-[900px]:grid-cols-4">
          {stats.map((stat) => (
            <li key={stat} className="border-t-2 border-accent pt-3">
              <p className="display-title">{t(`stats.${stat}.figure`)}</p>
              <p className="mt-1 text-muted">{t(`stats.${stat}.label`)}</p>
            </li>
          ))}
        </ul>

        <section id="features">
          <h2 className="display-title reveal max-w-[18ch]">{t("features.title")}</h2>
          <div className="mt-8 grid gap-4 min-[900px]:grid-cols-12">
            {features.map(([name, span]) => (
              <article key={name} className={`reveal lift flex flex-col justify-between gap-6 rounded-lg bg-surface p-6 ${span}`}>
                <Art name={name} />
                <div>
                  <h3 className="text-lead">{t(`features.${name}.title`)}</h3>
                  <p className="mt-2 max-w-[52ch] text-muted">{t(`features.${name}.body`)}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        <section id="how">
          <h2 className="display-title reveal">{t("how.title")}</h2>
          <ol className="mt-8 grid gap-8 min-[900px]:grid-cols-3">
            {steps.map((step, i) => (
              <li key={step} className="reveal" style={order(i)}>
                <span aria-hidden className="display-title text-accent">
                  {i + 1}
                </span>
                <span aria-hidden className="mt-3 block h-1 rounded-mark bg-accent-soft" />
                <h3 className="mt-4 text-lead">{t(`how.${step}.title`)}</h3>
                <p className="mt-2 text-muted">{t(`how.${step}.body`)}</p>
              </li>
            ))}
          </ol>
          <div className="reveal mt-10 rounded-lg bg-accent-soft p-6">
            <h3 className="text-lead">{t("limits")}</h3>
            <p className="mt-2 max-w-[70ch]">{t("how.facts")}</p>
          </div>
        </section>

        <section id="questions" className="grid gap-6 min-[900px]:grid-cols-[1fr_2fr]">
          <h2 className="display-title reveal">{t("faq.title")}</h2>
          <div className="grid gap-2">
            {questions.map((question) => (
              <details key={question} className="reveal rounded-lg bg-surface">
                <summary className="flex min-h-14 cursor-pointer items-center justify-between gap-4 rounded-lg px-5 py-3 text-h2">
                  {t(`faq.${question}.q`)}
                  <span aria-hidden className="plus text-lead">
                    +
                  </span>
                </summary>
                <p className="max-w-[68ch] px-5 pb-4 text-muted">{t(`faq.${question}.a`)}</p>
              </details>
            ))}
          </div>
        </section>

        <section className="on-green reveal grid justify-items-center gap-4 rounded-lg px-5 py-16 text-center">
          <h2 className="display-title max-w-[20ch]">{t("cta.title")}</h2>
          <p className="text-h2 font-normal opacity-90">{t("cta.body")}</p>
          <MagneticLink href="#sign-in" className={`${pill} glow mt-2 h-13 bg-on-primary px-8 text-h2 text-primary transition-[translate] duration-200`}>
            {t("cta.button")}
          </MagneticLink>
        </section>
      </main>

      <footer className="mt-12 overflow-x-clip">
        <nav aria-label={t("footer.label")} className="flex flex-wrap gap-2 border-t border-border pt-4">
          <a href={`/${locale}/privacy`} className={`${pill} border-[1.5px] border-control`}>
            {t("footer.privacy")}
          </a>
          <a href={`/${other}`} lang={other} hrefLang={other} className={`${pill} border-[1.5px] border-control`}>
            {common("switchLanguage")}
          </a>
        </nav>
        {/* Drawn by CSS: decoration, not text to be read. */}
        <p aria-hidden data-word={common("appName")} className="mt-6 text-center text-[22vw] leading-[0.9] font-[650] tracking-tight text-accent-soft before:content-[attr(data-word)] min-[1200px]:text-[264px]" />
      </footer>
    </div>
  );
}
