"use client";

import { unstable_rethrow } from "next/navigation";
import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { confirmAction, forgotPasswordAction, resetPasswordAction, signInAction, signUpAction } from "@/app/auth/email/actions";
import { GoogleSignIn } from "@/components/google-sign-in";
import { MIN_PASSWORD, type EmailState } from "@/lib/auth/email";
import { Turnstile } from "./turnstile";

const actions = { signUp: signUpAction, signIn: signInAction, forgot: forgotPasswordAction, reset: resetPasswordAction, confirm: confirmAction };
export type AuthKind = keyof typeof actions;

type Props = {
  kind: AuthKind;
  locale: string;
  next?: string;
  token?: string;
  /** An emailed link that could not be used brought the person here. */
  expired?: boolean;
  /** The address is confirmed, but the password chosen there was not accepted. */
  confirmed?: boolean;
  google?: { clientId: string; mode: "popup" | "redirect" };
  siteKey?: string;
};

type Shown = Props & { restart: () => void };

/** One form for the five signed-out screens; "Use another address" starts it over. */
export function AuthForm(props: Props) {
  const [round, setRound] = useState(0);
  return <Round key={round} {...props} restart={() => setRound(round + 1)} />;
}

function Round({ kind, locale, next, token, expired, confirmed, google, siteKey, restart }: Shown) {
  const t = useTranslations("auth");
  const [result, send, pending] = useActionState(async (previous: EmailState | null, data: FormData): Promise<EmailState> => {
    try {
      return await actions[kind](previous, data);
    } catch (error) {
      unstable_rethrow(error); // a redirect is how success leaves the page
      return { state: navigator.onLine ? "failed" : "offline" };
    }
  }, null);
  const [password, setPassword] = useState("");
  const [shown, setShown] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const alert = useRef<HTMLDivElement>(null);
  const form = useRef<HTMLFormElement>(null);

  const sent = result?.state === "sent";
  const bad = result?.state === "invalid" ? result.fields : [];
  const code = result && result.state !== "invalid" && result.state !== "sent" && result.state !== "in" ? result.state : !result && expired ? "expired" : null;

  useEffect(() => {
    if (!result) return;
    if (result.state === "sent") title.current?.focus();
    else if (result.state === "invalid") form.current?.querySelector<HTMLInputElement>('[aria-invalid="true"]')?.focus();
    else alert.current?.focus();
  }, [result]);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); // our own call, so React does not empty the fields afterwards
    if (pending) return;
    const data = new FormData(event.currentTarget);
    data.set("browserLanguage", navigator.language);
    data.set("timezone", Intl.DateTimeFormat().resolvedOptions().timeZone ?? "");
    startTransition(() => send(data));
  }

  const heading = sent ? (kind === "signUp" ? "check" : "sent") : kind;
  const fresh = kind === "signUp" || kind === "reset" || kind === "confirm";
  const keep = next ? `?next=${encodeURIComponent(next)}` : "";
  const to = (page: string, label: string) => <a href={`/${locale}/${page}${keep}`}>{label}</a>;
  const passwordError =
    kind === "signIn"
      ? password === "" ? "password" : "long"
      : new TextEncoder().encode(password).length > 72 ? "long" : "short";

  const head = (
    <>
      <h1 ref={title} tabIndex={-1}>
        {t.rich(`${heading}.title`, { i: (text) => <i>{text}</i> })}
      </h1>
      <p className="lead">{t(confirmed && !sent ? "reset.confirmed" : `${heading}.lead`)}</p>
    </>
  );

  if (sent) {
    return (
      <div className="rows">
        <svg className="tick" viewBox="0 0 72 72" aria-hidden="true">
          <circle cx="36" cy="36" r="32" />
          <path d="M22 37l10 10 19-20" />
        </svg>
        {head}
        <p className="hint">{t("spam")}</p>
        <div className="links">
          <button type="button" onClick={restart}>
            {t("again")}
          </button>
          {to("sign-in", t("toSignIn"))}
        </div>
      </div>
    );
  }

  return (
    <div className="rows">
      {head}
      {google && (
        <>
          <GoogleSignIn clientId={google.clientId} locale={locale} mode={google.mode} next={next} />
          <p className="or">{t("or")}</p>
        </>
      )}
      <form ref={form} action={send} onSubmit={submit} noValidate className="rows">
        <input type="hidden" name="locale" value={locale} />
        {next && <input type="hidden" name="next" value={next} />}
        {token && <input type="hidden" name="token_hash" value={token} />}
        {code && (
          <div ref={alert} role="alert" tabIndex={-1} className="alert">
            {t(`errors.${code}`)}
            {code === "expired" && (kind === "reset" || kind === "confirm") && (
              <>
                <br />
                {to(kind === "reset" ? "forgot-password" : "sign-up", t("newLink"))}
              </>
            )}
          </div>
        )}
        {(kind === "signUp" || kind === "signIn" || kind === "forgot") && (
          <div className="field">
            <label htmlFor="email">{t("email")}</label>
            <span className="box">
              <input id="email" name="email" type="email" autoComplete="email" aria-invalid={bad.includes("email")} aria-describedby={bad.includes("email") ? "email-error" : undefined} />
            </span>
            {bad.includes("email") && (
              <p id="email-error" className="error">
                {t("errors.email")}
              </p>
            )}
          </div>
        )}
        {kind !== "forgot" && (
          <div className="field">
            <label htmlFor="password">{t(kind === "reset" ? "newPassword" : "password")}</label>
            {kind === "confirm" && (
              <p id="password-why" className="hint">
                {t("confirm.why")}
              </p>
            )}
            <span className="box">
              <input
                id="password"
                name="password"
                type={shown ? "text" : "password"}
                autoComplete={fresh ? "new-password" : "current-password"}
                onChange={(event) => setPassword(event.target.value)}
                aria-invalid={bad.includes("password")}
                aria-describedby={[kind === "confirm" && "password-why", fresh && "password-count", bad.includes("password") && "password-error"].filter(Boolean).join(" ") || undefined}
              />
              <button type="button" aria-pressed={shown} aria-controls="password" onClick={() => setShown(!shown)}>
                {t(shown ? "hide" : "show")}
              </button>
            </span>
            {fresh && (
              <>
                <span className="meter" aria-hidden="true">
                  {Array.from({ length: MIN_PASSWORD }, (_, i) => (
                    <i key={i} className={i < password.length ? "on" : undefined} />
                  ))}
                </span>
                <p id="password-count" className="hint" aria-live="polite">
                  {password.length >= MIN_PASSWORD ? t("enough") : t("count", { count: password.length })}
                </p>
              </>
            )}
            {bad.includes("password") && (
              <p id="password-error" className="error">
                {t(`errors.${passwordError}`)}
              </p>
            )}
          </div>
        )}
        {siteKey && (kind === "signUp" || kind === "signIn" || kind === "forgot") && <Turnstile siteKey={siteKey} locale={locale} reply={result} />}
        {/* aria-disabled, not disabled: the focus stays on the button while we wait. */}
        <button type="submit" className="btn" aria-disabled={pending}>
          {pending && <span className="spin" aria-hidden="true" />}
          {t(`${kind}.${pending ? "busy" : "button"}`)}
        </button>
      </form>
      {kind === "signUp" && (
        <p className="hint">
          {t.rich("notice", { policy: (text) => <a href={`/${locale}/privacy`}>{text}</a> })}
        </p>
      )}
      <div className="links">
        {kind === "signUp" ? (
          to("sign-in", t("have"))
        ) : kind === "signIn" ? (
          <>
            {to("forgot-password", t("forgotLink"))}
            {to("sign-up", t("createLink"))}
          </>
        ) : (
          to("sign-in", t("toSignIn"))
        )}
      </div>
    </div>
  );
}
