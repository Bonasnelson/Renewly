import { language } from "@/lib/supabase/sign-in";

export type AuthError = { message: string; code?: string; status?: number };
type Field = "email" | "password";
export type EmailState =
  | { state: "invalid"; fields: Field[] }
  | { state: "sent" | "in" | "wrong" | "listed" | "captcha" | "wait" | "offline" | "failed" | "expired" | "same" };

export const MIN_PASSWORD = 10;
// The password hash reads 72 bytes and no more; Supabase refuses longer ones.
const fits = (password: string) => password !== "" && new TextEncoder().encode(password).length <= 72;
const isNewPassword = (password: string) => password.length >= MIN_PASSWORD && fits(password);
const isEmail = (email: string) => email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
const invalid = (...fields: Field[]): EmailState => ({ state: "invalid", fields });

/** Refusals that do not depend on whether the address has an account, so they may be shown. */
function shared(error: AuthError): EmailState | null {
  if (error.code === "captcha_failed") return { state: "captcha" };
  if (error.code === "over_request_rate_limit") return { state: "wait" };
  if (error.status === 0) return { state: "offline" };
  return null;
}

/**
 * Answers no sooner than `ms`. An address with an account is hashed for or written to, and one without is
 * answered at once, so the time taken would say which it is.
 * shortcut: a send slower than this still shows; raise it if the test project's mail takes longer.
 */
export const steady = async <T>(ms: number, work: Promise<T>): Promise<T> =>
  (await Promise.all([work, new Promise((done) => setTimeout(done, ms))]))[0];

/** True when this session began with an emailed link in the last ten minutes. Supabase signs the claim. */
export function usedEmailLink(amr: unknown, now = Date.now() / 1000): boolean {
  return Array.isArray(amr) && amr.some((entry) => entry?.method === "otp" && now - entry.timestamp < 600);
}

type Input = { email: string; password: string; captcha?: string };
type Ask = (email: string, password: string, captcha?: string) => Promise<AuthError | null>;

export async function signUpWithEmail({ email, password, captcha }: Input, signUp: Ask): Promise<EmailState> {
  const address = email.trim();
  const fields: Field[] = [];
  if (!isEmail(address)) fields.push("email");
  if (!isNewPassword(password)) fields.push("password");
  if (fields.length) return invalid(...fields);

  const error = await signUp(address, password, captcha);
  if (!error) return { state: "sent" };
  if (error.code === "signup_disabled" || error.message.includes("not_listed")) return { state: "listed" };
  if (error.code === "weak_password") return invalid("password");
  // Anything else (the email limit, a failed send) may happen for one address and not another.
  return shared(error) ?? { state: "sent" };
}

export async function signInWithEmail({ email, password, captcha }: Input, signIn: Ask): Promise<EmailState> {
  const address = email.trim();
  if (!isEmail(address)) return invalid("email");
  if (!fits(password)) return invalid("password");

  const error = await signIn(address, password, captcha);
  if (!error) return { state: "in" };
  if (error.code === "invalid_credentials" || error.code === "email_not_confirmed") return { state: "wrong" };
  return shared(error) ?? { state: "failed" };
}

export async function requestReset(
  { email, captcha }: { email: string; captcha?: string },
  send: (email: string, captcha?: string) => Promise<AuthError | null>,
): Promise<EmailState> {
  const address = email.trim();
  if (!isEmail(address)) return invalid("email");
  const error = await send(address, captcha);
  return (error && shared(error)) || { state: "sent" };
}

/**
 * Confirming proves who owns the address, not who chose the password given at sign-up (Supabase keeps
 * the first one), so the person who confirms sets it. "choose": it could not be set and is asked again.
 */
export async function confirmEmail(
  { token, password }: { token: string; password: string },
  ports: {
    verify(token: string): Promise<AuthError | null>;
    update(password: string): Promise<AuthError | null>;
  },
): Promise<EmailState | { state: "choose" }> {
  // Checked first, so a refused password does not use up the link.
  if (!isNewPassword(password)) return invalid("password");

  const error = await ports.verify(token);
  if (error) return shared(error) ?? { state: "expired" };

  const refused = await ports.update(password);
  if (!refused || refused.code === "same_password") return { state: "in" };
  // Nobody can tell whose the first password is, so it stops working.
  await ports.update(crypto.randomUUID());
  return { state: "choose" };
}

export async function setPassword(
  { token, password }: { token?: string; password: string },
  ports: {
    verify(token: string): Promise<AuthError | null>;
    /** True when this browser used an emailed link a short while ago. */
    recovering(): Promise<boolean>;
    update(password: string): Promise<AuthError | null>;
    finish(): Promise<void>;
  },
): Promise<EmailState> {
  // Checked first, so a refused password does not use up the link.
  if (!isNewPassword(password)) return invalid("password");

  const error = token ? await ports.verify(token) : null;
  if (error?.status === 0) return { state: "offline" };
  if ((!token || error) && !(await ports.recovering())) return (error && shared(error)) || { state: "expired" };

  const refused = await ports.update(password);
  if (refused) {
    if (refused.code === "same_password") return { state: "same" };
    if (refused.code === "weak_password") return invalid("password");
    return { state: refused.status === 0 ? "offline" : "failed" };
  }
  await ports.finish();
  return { state: "in" };
}

/**
 * Where an emailed link leads. The token is not used here: mail scanners open links, and it works
 * once. The page asks the person to press a button first.
 */
export function confirmTarget(query: URLSearchParams): string {
  const locale = language(query.get("lang"));
  const token = query.get("token_hash") ?? "";
  const type = query.get("type");
  const page = type === "email" ? "confirm" : type === "recovery" ? "reset-password" : null;
  return page && /^[\w-]{16,128}$/.test(token)
    ? `/${locale}/${page}?token_hash=${token}`
    : `/${locale}/sign-in?link=expired`;
}
