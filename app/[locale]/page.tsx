import { redirect } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { GoogleSignIn } from "@/components/google-sign-in";
import { ForgetCopy } from "@/components/offline";
import { PublicHeader } from "@/components/public-header";
import { homePath } from "@/lib/auth/landing";
import { returnPath } from "@/lib/auth/return-path";
import { createClient } from "@/lib/supabase/server";
import { signInMessages } from "@/lib/supabase/sign-in";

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

const reminderMark = "inline-block size-3.5 rounded-full border-[3px] border-accent bg-surface";
const dueMark = "inline-block h-[18px] w-[7px] rounded-mark bg-accent";

export default async function SignInPage({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const { signin, mode, next: asked, account } = await searchParams;
  const t = await getTranslations("sign-in");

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
    <div className="mx-auto grid max-w-[960px] gap-4 p-4 pb-12">
      <ForgetCopy />
      <PublicHeader locale={locale} />
      <main className="grid items-start gap-4 min-[700px]:grid-cols-2">
        <section className="rounded-lg bg-surface p-5">
          <h1 className="text-h1">{t("title")}</h1>
          <p className="mt-3">{t("intro")}</p>
          {account === "deleted" && (
            <p role="status" className="mt-4 font-semibold">
              {t("deleted")}
            </p>
          )}
          {message && (
            <p role="alert" className="mt-4 text-small font-semibold text-warning">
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
            <p role="status" className="mt-4 text-muted">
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
        </section>
        <section className="rounded-lg bg-surface p-5">
          <h2 className="mb-3 text-h2">{t("example.title")}</h2>
          {examples.map(([name, reminder, due]) => (
            <div key={name} className="grid min-h-[34px] grid-cols-[132px_1fr] items-center">
              <span className="text-small">{t(`example.${name}`)}</span>
              <span aria-hidden className="relative h-[34px] border-l border-border">
                <span
                  className="absolute top-4 h-0.5 bg-accent-soft"
                  style={{ left: `${reminder}%`, width: `${due - reminder}%` }}
                />
                <span
                  className={`${reminderMark} absolute top-2.5 -ml-[7px]`}
                  style={{ left: `${reminder}%` }}
                />
                <span className={`${dueMark} absolute top-2`} style={{ left: `${due}%` }} />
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
        </section>
        <section className="rounded-lg bg-surface p-5 min-[700px]:col-span-2">
          <h2 className="text-h2">{t("how.title")}</h2>
          <ol className="mt-3 grid gap-4 min-[700px]:grid-cols-3">
            {steps.map((step) => (
              <li key={step} className="border-t border-border pt-3">
                <h3 className="font-semibold">{t(`how.${step}.title`)}</h3>
                <p className="mt-1 text-muted">{t(`how.${step}.body`)}</p>
              </li>
            ))}
          </ol>
          <p className="mt-4 text-small text-muted">{t("how.facts")}</p>
        </section>
      </main>
    </div>
  );
}
