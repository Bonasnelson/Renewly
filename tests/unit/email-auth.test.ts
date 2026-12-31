import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  confirmEmail,
  confirmTarget,
  requestReset,
  setPassword,
  signInWithEmail,
  signUpWithEmail,
  usedEmailLink,
  type AuthError,
} from "@/lib/auth/email";
import { confirmAction, forgotPasswordAction, resetPasswordAction, signInAction, signUpAction } from "@/app/auth/email/actions";

const jar = new Map<string, string>();
vi.mock("next/headers", () => ({
  cookies: async () => ({
    getAll: () => [...jar].map(([name, value]) => ({ name, value })),
    get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
    set: (name: string, value: string) => void (value ? jar.set(name, value) : jar.delete(name)),
  }),
}));

const good = { email: " sam@example.test ", password: "four plain words", captcha: "t" };
const answer = (error: AuthError | null) => vi.fn(async () => error);
const error = (code: string, status = 400, message = code): AuthError => ({ code, status, message });
const unreachable: AuthError = { status: 0, message: "fetch failed" };

describe("sign up", () => {
  test("hands the trimmed address, the password and the check token to Supabase", async () => {
    const signUp = answer(null);
    expect(await signUpWithEmail(good, signUp)).toEqual({ state: "sent" });
    expect(signUp).toHaveBeenCalledWith("sam@example.test", "four plain words", "t");
  });

  test.each([
    ["no address", { ...good, email: "" }, ["email"]],
    ["not an address", { ...good, email: "sam@example" }, ["email"]],
    ["9 characters", { ...good, password: "123456789" }, ["password"]],
    ["more than 72 bytes", { ...good, password: "é".repeat(37) }, ["password"]],
    ["both", { email: "x", password: "" }, ["email", "password"]],
  ])("%s is refused before Supabase is asked", async (_, input, fields) => {
    const signUp = answer(null);
    expect(await signUpWithEmail(input, signUp)).toEqual({ state: "invalid", fields });
    expect(signUp).not.toHaveBeenCalled();
  });

  // Each of these can happen for one address and not another, so none may look different from success.
  test.each([
    ["the email limit", error("over_email_send_rate_limit", 429)],
    ["a failed send", error("unexpected_failure", 500, "Error sending confirmation email")],
    ["a taken address", error("user_already_exists", 422)],
  ])("%s answers like a sent email", async (_, failure) => {
    expect(await signUpWithEmail(good, answer(failure))).toEqual({ state: "sent" });
  });

  test.each([
    ["an unlisted address", error("unexpected_failure", 403, "not_listed"), "listed"],
    ["sign-up switched off", error("signup_disabled", 422), "listed"],
    ["a failed bot check", error("captcha_failed"), "captcha"],
    ["too many requests", error("over_request_rate_limit", 429), "wait"],
    ["no connection", unreachable, "offline"],
  ])("%s is said", async (_, failure, state) => {
    expect(await signUpWithEmail(good, answer(failure))).toEqual({ state });
  });

  test("a password Supabase finds weak is a field error", async () => {
    expect(await signUpWithEmail(good, answer(error("weak_password", 422)))).toEqual({
      state: "invalid",
      fields: ["password"],
    });
  });
});

describe("sign in", () => {
  test("succeeds", async () => {
    expect(await signInWithEmail(good, answer(null))).toEqual({ state: "in" });
  });

  test("a short password is still tried: the rule is for new passwords", async () => {
    expect(await signInWithEmail({ ...good, password: "short" }, answer(null))).toEqual({ state: "in" });
  });

  test.each([
    ["a wrong password", error("invalid_credentials")],
    ["an unconfirmed address", error("email_not_confirmed")],
  ])("%s gets the one same answer", async (_, failure) => {
    expect(await signInWithEmail(good, answer(failure))).toEqual({ state: "wrong" });
  });

  test.each([
    [error("captcha_failed"), "captcha"],
    [error("over_request_rate_limit", 429), "wait"],
    [unreachable, "offline"],
    [error("unexpected_failure", 500), "failed"],
  ])("%o", async (failure, state) => {
    expect(await signInWithEmail(good, answer(failure))).toEqual({ state });
  });
});

describe("forgot password", () => {
  test.each([
    ["success", null],
    ["the email limit", error("over_email_send_rate_limit", 429)],
    ["a failed send", error("unexpected_failure", 500)],
  ])("%s gives the same answer", async (_, failure) => {
    expect(await requestReset(good, answer(failure))).toEqual({ state: "sent" });
  });

  test.each([
    [error("captcha_failed"), "captcha"],
    [error("over_request_rate_limit", 429), "wait"],
    [unreachable, "offline"],
  ])("%o is said", async (failure, state) => {
    expect(await requestReset(good, answer(failure))).toEqual({ state });
  });
});

describe("new password", () => {
  const ports = (over: Partial<Parameters<typeof setPassword>[1]> = {}) => ({
    verify: answer(null),
    recovering: vi.fn(async () => false),
    update: answer(null),
    finish: vi.fn(async () => {}),
    ...over,
  });
  const input = { token: "a".repeat(56), password: "four plain words" };

  test("uses the emailed token, saves, then signs out the other sessions", async () => {
    const p = ports();
    expect(await setPassword(input, p)).toEqual({ state: "in" });
    expect(p.verify).toHaveBeenCalledWith(input.token);
    expect(p.update).toHaveBeenCalledWith(input.password);
    expect(p.finish).toHaveBeenCalled();
  });

  test("a short password does not use up the token", async () => {
    const p = ports();
    expect(await setPassword({ ...input, password: "short" }, p)).toEqual({
      state: "invalid",
      fields: ["password"],
    });
    expect(p.verify).not.toHaveBeenCalled();
  });

  test("without a fresh emailed link, a signed-in browser cannot set a password", async () => {
    const p = ports();
    expect(await setPassword({ ...input, token: undefined }, p)).toEqual({ state: "expired" });
    expect(p.update).not.toHaveBeenCalled();
  });

  test("a used or expired link", async () => {
    const p = ports({ verify: answer(error("otp_expired", 403)) });
    expect(await setPassword(input, p)).toEqual({ state: "expired" });
    expect(p.update).not.toHaveBeenCalled();
  });

  test("a rate-limited link says to wait, not that it expired", async () => {
    const p = ports({ verify: answer(error("over_request_rate_limit", 429)) });
    expect(await setPassword(input, p)).toEqual({ state: "wait" });
    expect(p.update).not.toHaveBeenCalled();
  });

  test("a second try after the token was used goes through", async () => {
    const p = ports({ verify: answer(error("otp_expired", 403)), recovering: vi.fn(async () => true) });
    expect(await setPassword(input, p)).toEqual({ state: "in" });
  });

  test.each([
    [error("same_password", 422), "same"],
    [unreachable, "offline"],
    [error("unexpected_failure", 500), "failed"],
  ])("%o does not sign anyone out", async (failure, state) => {
    const p = ports({ update: answer(failure) });
    expect(await setPassword(input, p)).toEqual({ state });
    expect(p.finish).not.toHaveBeenCalled();
  });
});

describe("confirming an address", () => {
  const input = { token: "a".repeat(56), password: "four plain words" };
  const ports = (over: { verify?: ReturnType<typeof answer>; update?: ReturnType<typeof answer> } = {}) => ({
    verify: answer(null),
    update: answer(null),
    ...over,
  });

  test("uses the link, then sets the password typed on the page", async () => {
    const p = ports();
    expect(await confirmEmail(input, p)).toEqual({ state: "in" });
    expect(p.verify).toHaveBeenCalledWith(input.token);
    expect(p.update.mock.calls).toEqual([["four plain words"]]);
  });

  test.each(["123456789", "é".repeat(37), ""])("%j does not use up the link", async (password) => {
    const p = ports();
    expect(await confirmEmail({ ...input, password }, p)).toEqual({ state: "invalid", fields: ["password"] });
    expect(p.verify).not.toHaveBeenCalled();
  });

  test.each([
    [error("otp_expired", 403), "expired"],
    [unreachable, "offline"],
    [error("over_request_rate_limit", 429), "wait"],
  ])("a link refused with %o sets no password", async (failure, state) => {
    const p = ports({ verify: answer(failure) });
    expect(await confirmEmail(input, p)).toEqual({ state });
    expect(p.update).not.toHaveBeenCalled();
  });

  test("the password it already has counts as set", async () => {
    const p = ports({ update: answer(error("same_password", 422)) });
    expect(await confirmEmail(input, p)).toEqual({ state: "in" });
    expect(p.update.mock.calls).toEqual([["four plain words"]]);
  });

  test.each([error("weak_password", 422), unreachable, error("unexpected_failure", 500)])(
    "when it cannot be set (%o), the first password stops working and one is chosen again",
    async (failure) => {
      const p = ports({ update: answer(failure) });
      expect(await confirmEmail(input, p)).toEqual({ state: "choose" });
      expect(p.update.mock.calls).toEqual([["four plain words"], [expect.stringMatching(/^[\w-]{36}$/)]]);
    },
  );
});

describe("the emailed link", () => {
  const token = "pkce_" + "a".repeat(56);
  const target = (query: string) => confirmTarget(new URLSearchParams(query));

  test("goes to a page that asks before using the token", () => {
    expect(target(`token_hash=${token}&type=email&lang=fr`)).toBe(`/fr/confirm?token_hash=${token}`);
    expect(target(`token_hash=${token}&type=recovery&lang=en`)).toBe(`/en/reset-password?token_hash=${token}`);
  });

  test.each([
    ["no token", "type=email&lang=en"],
    ["a token that is not one", "token_hash=%2F%2Fevil.example&type=email"],
    ["another type", `token_hash=${token}&type=invite`],
    ["a type that is a built-in name", `token_hash=${token}&type=constructor`],
  ])("%s goes to sign-in", (_, query) => {
    expect(target(query)).toBe("/en/sign-in?link=expired");
  });

  test("an unknown language falls back to English and extra values are dropped", () => {
    expect(target(`token_hash=${token}&type=email&lang=de&next=//evil.example`)).toBe(`/en/confirm?token_hash=${token}`);
  });
});

describe("proof that the mailbox was used just now", () => {
  const now = 1_000_000;
  test.each([
    ["an emailed link a minute ago", [{ method: "otp", timestamp: now - 60 }], true],
    ["an emailed link eleven minutes ago", [{ method: "otp", timestamp: now - 660 }], false],
    ["a password", [{ method: "password", timestamp: now }], false],
    ["Google", [{ method: "oauth", timestamp: now }], false],
    ["nothing", undefined, false],
  ])("%s", (_, amr, fresh) => {
    expect(usedEmailLink(amr, now)).toBe(fresh);
  });
});

/** The real actions and Supabase client, with Supabase's HTTP answers made here. */
describe("actions", () => {
  const calls: { method: string; path: string; body: Record<string, unknown> }[] = [];
  const now = () => Math.floor(Date.now() / 1000);
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const user = () => ({
    id: "00000000-0000-4000-8000-000000000000",
    aud: "authenticated",
    email: "sam@example.test",
    created_at: "2026-12-30T12:00:00Z",
  });
  const session = (method: string) => ({
    access_token: [{ alg: "HS256", typ: "JWT" }, { sub: user().id, exp: now() + 3600, amr: [{ method, timestamp: now() }] }]
      .map(part)
      .concat("c2ln")
      .join("."),
    refresh_token: "r",
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now() + 3600,
    user: user(),
  });
  const form = (fields: Record<string, string>) => {
    const data = new FormData();
    for (const [name, value] of Object.entries({ locale: "en", ...fields })) data.set(name, value);
    return data;
  };
  const changed = () => calls.filter((c) => c.method === "PUT").map((c) => c.body.password);

  function supabaseAnswers(verified: object, refuseFirstChange?: string) {
    vi.stubGlobal("fetch", async (url: string | URL, init?: RequestInit) => {
      const { pathname } = new URL(url);
      const method = init?.method ?? "GET";
      calls.push({ method, path: pathname, body: init?.body ? JSON.parse(String(init.body)) : {} });
      if (pathname.endsWith("/verify")) return Response.json(verified);
      if (pathname.endsWith("/user")) {
        if (refuseFirstChange && changed().length === 1)
          return Response.json({ code: 422, error_code: refuseFirstChange, msg: "no" }, { status: 422 });
        return Response.json(user());
      }
      if (pathname.endsWith("/logout")) return new Response(null, { status: 204 });
      if (pathname.endsWith("/profiles")) return Response.json([{ language: "en", saved_at: "2026-12-30T12:00:00Z" }]);
      if (pathname.endsWith("/token"))
        return Response.json({ code: 400, error_code: "invalid_credentials", msg: "no" }, { status: 400 });
      return Response.json({});
    });
  }

  beforeEach(() => {
    jar.clear();
    calls.length = 0;
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost:1");
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "test");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  const redirectTo = (path: string) => expect.objectContaining({ digest: expect.stringContaining(`;${path};`) });

  const confirm = (password: string) => confirmAction(null, form({ token_hash: "t", password }));

  test("confirming sets the password typed on the page", async () => {
    supabaseAnswers(session("otp"));
    await expect(confirm("four plain words")).rejects.toEqual(redirectTo("/en/dashboard"));
    expect(changed()).toEqual(["four plain words"]);
  });

  test("a short password on the confirm page leaves the link unused", async () => {
    supabaseAnswers(session("otp"));
    expect(await confirm("short")).toEqual({ state: "invalid", fields: ["password"] });
    expect(calls).toEqual([]);
  });

  test("a password Supabase refuses after confirming is chosen on the reset page", async () => {
    supabaseAnswers(session("otp"), "weak_password");
    await expect(confirm("four plain words")).rejects.toEqual(redirectTo("/en/reset-password"));
    expect(changed()).toEqual(["four plain words", expect.stringMatching(/^[\w-]{36}$/)]);
  });

  test("a password session cannot set a new password, whatever cookie it carries", async () => {
    supabaseAnswers({});
    jar.set("sb-localhost-auth-token", JSON.stringify(session("password")));
    jar.set("rn_recovery", user().id);
    expect(await resetPasswordAction(null, form({ password: "four plain words" }))).toEqual({ state: "expired" });
    expect(changed()).toEqual([]);
  });

  test("a session from an emailed link can, without the token", async () => {
    supabaseAnswers({});
    jar.set("sb-localhost-auth-token", JSON.stringify(session("otp")));
    await expect(resetPasswordAction(null, form({ password: "four plain words" }))).rejects.toEqual(
      redirectTo("/en/dashboard"),
    );
    expect(changed()).toEqual(["four plain words"]);
  });

  // Real time, a lower bound only: how long it takes must not say whether the address has an account.
  test("no answer about an address comes at once", async () => {
    supabaseAnswers({});
    const started = Date.now();
    const timed = async (action: typeof signInAction) => {
      const state = await action(null, form({ email: "sam@example.test", password: "four plain words" }));
      return { ...state, after: Date.now() - started };
    };
    const [signUp, forgot, signIn] = await Promise.all([timed(signUpAction), timed(forgotPasswordAction), timed(signInAction)]);
    expect([signUp.state, forgot.state, signIn.state]).toEqual(["sent", "sent", "wrong"]);
    expect(signUp.after).toBeGreaterThanOrEqual(2900);
    expect(forgot.after).toBeGreaterThanOrEqual(2900);
    expect(signIn.after).toBeGreaterThanOrEqual(900);
  });
});
