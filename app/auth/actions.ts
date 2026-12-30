"use server";

import { cookies } from "next/headers";
import { createNonce } from "@/lib/supabase/nonce";
import { SIGN_IN_COOKIE, signInCookie, signInValue } from "@/lib/supabase/sign-in";

/** Keeps the one-time value in a cookie and gives the page only its hash, for Google. */
export async function startSignIn(
  locale: string,
  browser: { browserLanguage: string; timezone: string; next?: string },
): Promise<string> {
  const { raw, hashed } = await createNonce();
  (await cookies()).set(SIGN_IN_COOKIE, signInValue(locale, raw, browser), signInCookie(60 * 60));
  return hashed;
}
