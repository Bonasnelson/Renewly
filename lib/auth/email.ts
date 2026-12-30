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

export async function confirmEmail(
  token: string,
  verify: (token: string) => Promise<AuthError | null>,
): Promise<EmailState> {
  const error = await verify(token);
  if (!error) return { state: "in" };
  return { state: error.status === 0 ? "offline" : "expired" };
}

export async function setPassword(
  { token, password }: { token?: string; password: string },
  ports: {
    verify(token: string): Promise<AuthError | null>;
    /** True when this browser used a reset link for the signed-in account a short while ago. */
    recovering(): Promise<boolean>;
    remember(): Promise<void>;
    update(password: string): Promise<AuthError | null>;
    finish(): Promise<void>;
  },
): Promise<EmailState> {
  // Checked first, so a refused password does not use up the link.
  if (!isNewPassword(password)) return invalid("password");

  const error = token ? await ports.verify(token) : null;
  if (token && !error) await ports.remember();
  else if (error?.status === 0) return { state: "offline" };
  else if (!(await ports.recovering())) return { state: "expired" };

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
  const page = { email: "confirm", recovery: "reset-password" }[query.get("type") ?? ""];
  return page && /^[\w-]{16,128}$/.test(token)
    ? `/${locale}/${page}?token_hash=${token}`
    : `/${locale}/sign-in?link=expired`;
}
