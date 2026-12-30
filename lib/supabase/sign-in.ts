import { hasLocale } from "next-intl";
import type { Visit } from "@/lib/auth/landing";
import { returnPath } from "@/lib/auth/return-path";
import { routing } from "@/i18n/routing";

/**
 * Holds "<language>.<raw one-time value>.<browser language>.<timezone>.<asked page>" between the
 * sign-in page and /auth/google: Google's full-page post cannot carry them.
 */
export const SIGN_IN_COOKIE = "rn_signin";

/** The sign-up hook (database) must refuse with a message containing this. */
const NOT_LISTED = "not_listed";

export const signInMessages = ["closed", "offline", "stale", "listed"] as const;
export type SignInMessage = (typeof signInMessages)[number];
export type SignInError = { message: string; code?: string };

export const language = (value: unknown) =>
  typeof value === "string" && hasLocale(routing.locales, value) ? value : routing.defaultLocale;

/** Only the shape is checked here; the database knows which timezone names exist. */
export const timezoneShape = (value: string) => (/^[\w+\-/]{1,64}$/.test(value) ? value : "");

export function signInValue(
  locale: string,
  nonce: string,
  browser: { browserLanguage: string; timezone: string; next?: string },
): string {
  return [
    language(locale),
    nonce,
    language(browser.browserLanguage.slice(0, 2).toLowerCase()),
    timezoneShape(browser.timezone),
    returnPath(browser.next) ?? "",
  ].join(".");
}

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
  land: (visit: Visit) => Promise<string>,
): Promise<string> {
  const [page, nonce, browserLanguage, timezone = "", asked] = (cookie ?? "").split(".");
  const locale = language(page);
  const next = returnPath(asked);
  // Only Google's full-page mode posts g_csrf_token; our own popup form posts from our own site.
  const fullPage = fields.g_csrf_token !== undefined;
  const back = (result: SignInMessage) =>
    `/${locale}?signin=${result}${fullPage ? "&mode=redirect" : ""}${next ? `&next=${encodeURIComponent(next)}` : ""}`;

  const sameSite = fullPage
    ? fields.g_csrf_token !== "" && fields.g_csrf_token === csrfCookie
    : host !== null && hostOf(origin) === host;

  // A full-page post without its cookie is still a failed sign-in, never a stale page.
  if (!sameSite || !fields.credential) return back("closed");
  if (!nonce) return back("stale");

  const error = await signIn(fields.credential, nonce);
  if (error) return back(outcomeFor(error));
  return land({ locale, browserLanguage: language(browserLanguage), timezone, next });
}

/** SameSite=None: Google's full-page post comes from another site and must still carry it. */
export const signInCookie = (maxAge: number) =>
  ({ path: "/auth", httpOnly: true, secure: true, sameSite: "none", maxAge }) as const;
