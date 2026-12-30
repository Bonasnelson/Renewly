"use server";

import { cookies } from "next/headers";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { createNonce } from "@/lib/supabase/nonce";
import { SIGN_IN_COOKIE, signInCookie } from "@/lib/supabase/sign-in";

/** Keeps the one-time value in a cookie and gives the page only its hash, for Google. */
export async function startSignIn(locale: string): Promise<string> {
  const { raw, hashed } = await createNonce();
  const language = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  (await cookies()).set(SIGN_IN_COOKIE, `${language}.${raw}`, signInCookie(60 * 60));
  return hashed;
}
