import { Archivo, Instrument_Serif } from "next/font/google";
import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { GoogleSignIn } from "@/components/google-sign-in";
import { ForgetCopy } from "@/components/offline";
import { PauseMotion } from "@/components/pause-motion";
import { homePath } from "@/lib/auth/landing";
import { returnPath } from "@/lib/auth/return-path";
import { createClient } from "@/lib/supabase/server";
import { signInMessages } from "@/lib/supabase/sign-in";
import "./landing.css";

type Props = {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ signin?: string | string[]; mode?: string | string[]; next?: string | string[]; account?: string | string[] }>;
};

// next/font downloads both at build time and serves them from our own site. This page only.
const archivo = Archivo({ subsets: ["latin", "latin-ext"], variable: "--font-archivo" });
const serif = Instrument_Serif({ subsets: ["latin", "latin-ext"], weight: "400", style: "italic", variable: "--font-italic" });

const categories = ["subscriptions", "insurance", "warranties", "personal_documents", "vehicle_documents", "memberships"] as const;
const things = ["homeInsurance", "lease", "internet", "driversLicence", "registration", "carWarranty", "parkingPermit", "roadside"] as const;
const heights = [40, 62, 35, 80, 52, 44, 95, 58, 70, 46, 66, 88];
const marked = [3, 9, 17, 25];
const anchors = ["features", "how", "questions"] as const;
const facts = ["price", "bank", "languages"] as const;
const steps = ["add", "remind", "decide"] as const;
const moments = ["first", "second", "third", "fourth", "last"] as const;
const yours = ["take", "leave", "numbers"] as const;
const questions = ["free", "bank", "reach", "leave", "business", "identity"] as const;

/** The place of one piece in a staggered group, read by landing.css. */
const order = (i: number) => ({ "--i": i }) as CSSProperties;
const serifed = { i: (text: ReactNode) => <i>{text}</i> };

/** One made-up date: what it is, when, and how far away. */
function Due({ name, when, value }: { name: string; when: string; value: string }) {
  return (
    <div className="due">
      <p>
        <b>{name}</b>
        {when}
      </p>
      <em>{value}</em>
    </div>
  );
}

function Bars({ label }: { label: string }) {
  return (
    <div className="bars" role="img" aria-label={label}>
      {heights.map((height, i) => (
        <i key={i} style={{ height: `${height}%`, ...order(i) }} />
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

  const days = (count: number) => t("example.days", { count });
  const example = (key: "car" | "passport" | "trial" | "lease" | "warranty" | "permit" | "domain") => ({
    name: t(`example.${key}`),
    when: t(`example.${key}When`),
  });
  const chip = (left: string, right: string) => (
    <p className="chip">
      <span>{left}</span>
      <b>{right}</b>
    </p>
  );
  const art = {
    reminders: (
      <>
        {chip(t("features.reminders.first"), t("features.reminders.on"))}
        {chip(t("features.reminders.second"), t("features.reminders.on"))}
      </>
    ),
    calendar: (
      <div aria-hidden className="cal">
        {Array.from({ length: 28 }, (_, day) => (
          <i key={day} className={marked.includes(day) ? "on" : undefined} />
        ))}
      </div>
    ),
    files: (
      <>
        {chip(t("features.files.file"), t("features.files.attached"))}
        {chip(t("features.files.task"), t("features.files.todo"))}
      </>
    ),
    prices: (
      <>
        {chip(t("features.prices.before"), t("features.prices.beforeSum"))}
        {chip(t("features.prices.after"), t("features.prices.afterSum"))}
      </>
    ),
    import: (
      <>
        {chip(t("features.import.file"), t("features.import.rows"))}
        {chip(t("features.import.ready"), t("features.import.count"))}
      </>
    ),
    costs: <Bars label={t("example.chart")} />,
  };
  const stack = {
    add: (
      <>
        <Due {...example("car")} value={days(14)} />
        <Due {...example("passport")} value={days(121)} />
      </>
    ),
    remind: <Due {...example("trial")} value={days(3)} />,
    decide: (
      <>
        <Due name={t("example.car")} when={t("example.renewed")} value={t("example.done")} />
        <Due name={t("example.trial")} when={t("example.cancelled")} value={t("example.done")} />
      </>
    ),
  };
  const language = (className: string) => (
    <a href={`/${other}`} lang={other} hrefLang={other} className={className}>
      {common("switchLanguage")}
    </a>
  );

  return (
    <div className={`landing ${archivo.variable} ${serif.variable}`}>
      <ForgetCopy />
      <span aria-hidden className="progress" />
      <PauseMotion pause={t("pause")} play={t("play")} />

      <div className="hero">
        <div aria-hidden className="glows" />
        <div aria-hidden className="lines" />
        <div aria-hidden className="watermark" data-word={common("appName")} />
        <header className="wrap top">
          <a href={`/${locale}`} className="logo">
            {common("appName")}
          </a>
          <nav aria-label={t("nav.label")}>
            {anchors.map((part) => (
              <a key={part} href={`#${part}`}>
                {t(`nav.${part}`)}
              </a>
            ))}
          </nav>
          <div>
            {language("btn ghost")}
            <a href="#sign-in" className="btn">
              {t("nav.signIn")}
            </a>
          </div>
        </header>

        <main className="wrap center">
          <h1>
            {t("title")
              .split(" ")
              .map((word, i) => (
                <Fragment key={i}>
                  {i > 0 && " "}
                  <span className="word" style={order(i)}>
                    {word}
                  </span>
                </Fragment>
              ))}
          </h1>
          <p className="intro">{t("intro")}</p>
          <div id="sign-in" className="signin">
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
              <GoogleSignIn clientId={clientId} locale={locale} mode={mode === "redirect" ? "redirect" : "popup"} next={next} />
            ) : (
              <p role="status" className="text-muted">
                {t("notSetUp")}
              </p>
            )}
            <p className="mt-3 flex flex-wrap gap-3">
              <a href={`/${locale}/sign-up${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="btn ghost flex-auto">
                {t("createAccount")}
              </a>
              <a href={`/${locale}/sign-in${next ? `?next=${encodeURIComponent(next)}` : ""}`} className="btn ghost flex-auto">
                {t("withEmail")}
              </a>
            </p>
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
          <a href="#how" className="btn ghost">
            {t("see")}
          </a>

          <p className="label">{t("example.label")}</p>
          <div className="stage">
            <div className="playing grey left">
              <span>{t("example.passport")}</span>
              <b>{days(121)}</b>
              <span>{t("example.passportWhen")}</span>
            </div>
            <div className="playing orange right">
              <span>{t("example.car")}</span>
              <b>{days(14)}</b>
              <span>{t("example.carWhen")}</span>
            </div>
            <div className="window grid">
              {[
                [t("example.due30"), "4"],
                [t("example.expected"), t("example.sum")],
                [t("example.overdue"), "0"],
              ].map(([name, value]) => (
                <div key={name} className="card span-4">
                  <p>{name}</p>
                  <p className="big">{value}</p>
                </div>
              ))}
              <div className="card span-7">
                <Bars label={t("example.chart")} />
              </div>
              <div className="card span-5 stack">
                <Due {...example("car")} value={days(14)} />
                <Due {...example("trial")} value={days(3)} />
              </div>
            </div>
          </div>
        </main>
      </div>

      <section aria-label={t("strip")} className="band">
        {[tracked.slice(0, 7), tracked.slice(7)].map((row, line) => (
          <div key={line} className={`ticker ${line ? "back" : ""}`}>
            {[0, 1].map((copy) => (
              <ul key={copy} aria-hidden={copy === 1}>
                {row.map((name) => (
                  <li key={name}>{name}</li>
                ))}
              </ul>
            ))}
          </div>
        ))}
      </section>

      <section className="light">
        <div className="wrap grid">
          <h2 className="span-12 reveal">{t.rich("belief.title", serifed)}</h2>
          {facts.map((fact, i) => (
            <div key={fact} className="span-4 reveal fact" style={order(i)}>
              <p className="huge">
                {fact === "price" && <span>$</span>}
                {t(`belief.${fact}.figure`)}
              </p>
              <p>{t(`belief.${fact}.label`)}</p>
            </div>
          ))}
        </div>
      </section>

      <section id="features">
        <div className="wrap">
          <h2 className="reveal">{t.rich("features.title", serifed)}</h2>
          <div className="grid spaced">
            {(Object.keys(art) as (keyof typeof art)[]).map((name, i) => (
              <article key={name} className={`card span-4 reveal ${name === "calendar" || name === "costs" ? "warm" : ""}`} style={order(i % 3)}>
                <div className="mini">{art[name]}</div>
                <h3>{t(`features.${name}.title`)}</h3>
                <p>{t(`features.${name}.body`)}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how">
        <div className="wrap">
          <h2 className="center reveal">{t.rich("how.title", serifed)}</h2>
          <ol className="steps">
            {steps.map((step, i) => (
              <li key={step} className={`step step-${step}`} style={order(i)}>
                <div>
                  <h3>{t(`how.${step}.title`)}</h3>
                  <p>{t(`how.${step}.body`)}</p>
                </div>
                <div className="stack">{stack[step]}</div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="light">
        <div className="wrap center">
          <h2 className="reveal">{t.rich("timeline.title", serifed)}</h2>
          <p className="reveal">{t("timeline.body")}</p>
          <ul className="timeline">
            {moments.map((moment) => (
              <li key={moment}>
                <b>{t(`timeline.${moment}.at`)}</b>
                <span>{t(`timeline.${moment}.do`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section>
        <div className="wrap grid middle">
          <div className="span-6 reveal">
            <h2>{t.rich("push.title", serifed)}</h2>
            <p className="sub">{t("push.body")}</p>
            <p className="sub">{t("push.privacy")}</p>
          </div>
          <div className="span-6">
            <div className="phone">
              <p aria-hidden className="clock">
                9:00
              </p>
              {(["trial", "car", "passport", "warranty"] as const).map((key, i) => (
                <p key={key} className="note" style={order(i)}>
                  <b>{common("appName")}</b>
                  {t("example.reminder", { name: t(`example.${key}`) })}
                </p>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap grid middle">
          <div className="span-6">
            <div className="countdown">
              <svg viewBox="0 0 100 100" aria-hidden>
                <circle cx="50" cy="50" r="45" />
                <circle className="arc" cx="50" cy="50" r="45" pathLength="100" />
              </svg>
              <p>
                <b>3</b>
                {t("trials.left")}
              </p>
            </div>
          </div>
          <div className="span-6 reveal">
            <h2>{t.rich("trials.title", serifed)}</h2>
            <p className="sub">{t("trials.body")}</p>
          </div>
        </div>
      </section>

      <section>
        <div className="wrap grid middle">
          <div className="span-5 reveal">
            <h2>{t.rich("money.title", serifed)}</h2>
            <p className="sub">{t("money.body")}</p>
            <p className="big saved">{t("example.sum")}</p>
            <p>{t("money.saved")}</p>
          </div>
          <div className="card warm span-7 tall reveal">
            <Bars label={t("example.chart")} />
          </div>
        </div>
      </section>

      <section className="clipped">
        <div className="wrap center">
          <h2 className="reveal">{t.rich("list.title", serifed)}</h2>
          <p className="label">{t("example.label")}</p>
          <ul className="fan">
            {(
              [
                ["lease", 90, "grey"],
                ["warranty", 51, "pale"],
                ["trial", 3, "orange"],
                ["permit", 30, "grey"],
                ["domain", 8, "pale"],
              ] as const
            ).map(([key, count, tone]) => (
              <li key={key} className={`playing ${tone}`}>
                <span>{t(`example.${key}`)}</span>
                <b>{days(count)}</b>
                <span>{t(`example.${key}When`)}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="light">
        <div className="wrap">
          <h2 className="reveal">{t.rich("yours.title", serifed)}</h2>
          <div className="grid spaced">
            {yours.map((key, i) => (
              <div key={key} className="span-4 reveal" style={order(i)}>
                <h3>{t(`yours.${key}.title`)}</h3>
                <p>{t(`yours.${key}.body`)}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section id="questions">
        <div className="wrap grid">
          <h2 className="span-5 reveal">{t.rich("faq.title", serifed)}</h2>
          <div className="span-7 reveal">
            {questions.map((question) => (
              <details key={question}>
                <summary>{t(`faq.${question}.q`)}</summary>
                <p>{t(`faq.${question}.a`)}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <footer>
        <div className="wrap center closing reveal">
          <h2>{t.rich("cta.title", serifed)}</h2>
          <p>{t("cta.body")}</p>
          <a href="#sign-in" className="btn">
            {t("cta.button")}
          </a>
        </div>
        <nav aria-label={t("footer.label")} className="wrap foot">
          <span>{t("footer.line")}</span>
          <a href={`/${locale}/privacy`}>{t("footer.privacy")}</a>
          {language("")}
        </nav>
        {/* Drawn by CSS: decoration, not text to be read. */}
        <p aria-hidden className="wordmark">
          {[..."renewly."].map((letter, i) => (
            <span key={i} data-letter={letter} style={order(i)} />
          ))}
        </p>
      </footer>
    </div>
  );
}
