"use server";

import { redirect } from "next/navigation";
import {
  confirmEmail,
  requestReset,
  setPassword,
  signInWithEmail,
  signUpWithEmail,
  steady,
  usedEmailLink,
  type AuthError,
  type EmailState,
} from "@/lib/auth/email";
import { landingPath } from "@/lib/auth/landing";
import { returnPath } from "@/lib/auth/return-path";
import { createClient, profileStore } from "@/lib/supabase/server";
import { language, timezoneShape } from "@/lib/supabase/sign-in";

/*
 * Form fields: email, password, locale, browserLanguage, timezone, next, token_hash and, from the
 * bot check, cf-turnstile-response. Each action takes (previous state, form) for useActionState.
 */

// The shortest an answer about an address takes: sending mail is slow, checking a password less so.
const MAIL_FLOOR = 3000;
const PASSWORD_FLOOR = 1000;

type Client = NonNullable<Awaited<ReturnType<typeof createClient>>>;
const text = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
};
const input = (form: FormData) => ({
  email: text(form, "email"),
  password: text(form, "password"),
  captcha: text(form, "cf-turnstile-response") || undefined,
});

/** Codes only: no address, password or token reaches the log. */
function report(step: string, error: AuthError | null) {
  if (error && error.code !== "invalid_credentials") console.error(step, error.code, error.status);
  return error;
}

async function land(supabase: Client, form: FormData): Promise<never> {
  redirect(
    await landingPath(profileStore(supabase), {
      locale: language(text(form, "locale")),
      browserLanguage: language(text(form, "browserLanguage").slice(0, 2).toLowerCase()),
      timezone: timezoneShape(text(form, "timezone")),
      next: returnPath(text(form, "next")),
    }),
  );
}

export async function signUpAction(_: EmailState | null, form: FormData): Promise<EmailState> {
  const supabase = await createClient();
  if (!supabase) return { state: "failed" };
  return signUpWithEmail(input(form), async (email, password, captchaToken) => {
    const { error } = await steady(MAIL_FLOOR, supabase.auth.signUp({ email, password, options: { captchaToken } }));
    return report("sign-up", error);
  });
}

export async function signInAction(_: EmailState | null, form: FormData): Promise<EmailState> {
  const supabase = await createClient();
  if (!supabase) return { state: "failed" };
  const result = await signInWithEmail(input(form), async (email, password, captchaToken) => {
    const { error } = await steady(
      PASSWORD_FLOOR,
      supabase.auth.signInWithPassword({ email, password, options: { captchaToken } }),
    );
    return report("sign-in", error);
  });
  return result.state === "in" ? land(supabase, form) : result;
}

export async function forgotPasswordAction(_: EmailState | null, form: FormData): Promise<EmailState> {
  const supabase = await createClient();
  if (!supabase) return { state: "failed" };
  return requestReset(input(form), async (email, captchaToken) => {
    const { error } = await steady(MAIL_FLOOR, supabase.auth.resetPasswordForEmail(email, { captchaToken }));
    return report("forgot-password", error);
  });
}

export async function confirmAction(_: EmailState | null, form: FormData): Promise<EmailState> {
  const supabase = await createClient();
  if (!supabase) return { state: "failed" };
  const result = await confirmEmail(
    { token: text(form, "token_hash"), password: text(form, "password") },
    {
      async verify(token_hash) {
        const { error } = await supabase.auth.verifyOtp({ type: "email", token_hash });
        return report("confirm", error);
      },
      async update(password) {
        const { error } = await supabase.auth.updateUser({ password });
        return report("confirm-password", error);
      },
    },
  );
  if (result.state === "choose") redirect(`/${language(text(form, "locale"))}/reset-password`);
  return result.state === "in" ? land(supabase, form) : result;
}

export async function resetPasswordAction(_: EmailState | null, form: FormData): Promise<EmailState> {
  const supabase = await createClient();
  if (!supabase) return { state: "failed" };
  const result = await setPassword(
    { token: text(form, "token_hash") || undefined, password: text(form, "password") },
    {
      async verify(token_hash) {
        const { error } = await supabase.auth.verifyOtp({ type: "recovery", token_hash });
        return report("reset-link", error);
      },
      async recovering() {
        return usedEmailLink((await supabase.auth.getClaims()).data?.claims.amr);
      },
      async update(password) {
        const { error } = await supabase.auth.updateUser({ password });
        return report("new-password", error);
      },
      async finish() {
        report("sign-out-others", (await supabase.auth.signOut({ scope: "others" })).error);
      },
    },
  );
  return result.state === "in" ? land(supabase, form) : result;
}
