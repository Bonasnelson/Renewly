import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";

/** Holds "<language>.<raw one-time value>" between the sign-in page and /auth/google. */
export const SIGN_IN_COOKIE = "rn_signin";

/** The sign-up hook (database) must refuse with a message containing this. */
const NOT_LISTED = "not_listed";

export const signInMessages = ["closed", "offline", "stale", "listed"] as const;
export type SignInMessage = (typeof signInMessages)[number];
export type SignInError = { message: string; code?: string };

export type SignInRequest = {
  fields: { credential?: string; g_csrf_token?: string };
  cookie: string | undefined;
  csrfCookie: string | undefined;
  origin: string | null;
  host: string | null;
};

export function outcomeFor(error: SignInError): SignInMessage {
  return error.code === "signup_disabled" || error.message.includes(NOT_LISTED)
    ? "listed"
    : "closed";
}

const hostOf = (origin: string | null) =>
  origin && URL.canParse(origin) ? new URL(origin).host : null;

/** Checks a posted Google token and returns the path to send the browser to. */
export async function handleSignIn(
  { fields, cookie, csrfCookie, origin, host }: SignInRequest,
  signIn: (token: string, nonce: string) => Promise<SignInError | null>,
): Promise<string> {
  const [language, nonce] = (cookie ?? "").split(".");
  const locale = hasLocale(routing.locales, language) ? language : routing.defaultLocale;
  // Only Google's full-page mode posts g_csrf_token; our own popup form posts from our own site.
  const fullPage = fields.g_csrf_token !== undefined;
  const back = (result: string) =>
    `/${locale}?signin=${result}${fullPage && result !== "done" ? "&mode=redirect" : ""}`;

  const sameSite = fullPage
    ? fields.g_csrf_token !== "" && fields.g_csrf_token === csrfCookie
    : host !== null && hostOf(origin) === host;

  // A full-page post without its cookie is still a failed sign-in, never a stale page.
  if (!sameSite || !fields.credential) return back("closed");
  if (!nonce) return back("stale");

  const error = await signIn(fields.credential, nonce);
  return back(error ? outcomeFor(error) : "done");
}

/** SameSite=None: Google's full-page post comes from another site and must still carry it. */
export const signInCookie = (maxAge: number) =>
  ({ path: "/auth", httpOnly: true, secure: true, sameSite: "none", maxAge }) as const;
