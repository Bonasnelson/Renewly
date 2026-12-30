import { describe, expect, test, vi } from "vitest";
import {
  confirmEmail,
  confirmTarget,
  requestReset,
  setPassword,
  signInWithEmail,
  signUpWithEmail,
  type AuthError,
} from "@/lib/auth/email";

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
    remember: vi.fn(async () => {}),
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

test.each([
  [null, "in"],
  [error("otp_expired", 403), "expired"],
  [unreachable, "offline"],
])("confirming an address: %o", async (failure, state) => {
  expect(await confirmEmail("token", answer(failure))).toEqual({ state });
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
  ])("%s goes to sign-in", (_, query) => {
    expect(target(query)).toBe("/en/sign-in?link=expired");
  });

  test("an unknown language falls back to English and extra values are dropped", () => {
    expect(target(`token_hash=${token}&type=email&lang=de&next=//evil.example`)).toBe(`/en/confirm?token_hash=${token}`);
  });
});
