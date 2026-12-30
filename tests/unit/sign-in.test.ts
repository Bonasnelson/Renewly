import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { createNonce } from "@/lib/supabase/nonce";
import { handleSignIn, outcomeFor, type SignInRequest } from "@/lib/supabase/sign-in";

test("the one-time value goes to Google hashed (SHA-256, hex) and to Supabase raw", async () => {
  const { raw, hashed } = await createNonce();
  expect(raw).toMatch(/^[0-9a-f]{64}$/);
  expect(hashed).toBe(createHash("sha256").update(raw).digest("hex"));
  expect((await createNonce()).raw).not.toBe(raw);
});

const popup: SignInRequest = {
  fields: { credential: "google-token" },
  cookie: "fr.abc123",
  csrfCookie: undefined,
  origin: "https://renewly.example",
  host: "renewly.example",
};
const redirect: SignInRequest = {
  ...popup,
  fields: { credential: "google-token", g_csrf_token: "t1" },
  csrfCookie: "t1",
  origin: "https://accounts.google.com",
};
const accept = () => vi.fn(async () => null);

test.each([
  ["popup", popup],
  ["full page", redirect],
])("%s sign-in hands the token and the raw one-time value to Supabase", async (_, request) => {
  const signIn = accept();
  expect(await handleSignIn(request, signIn)).toBe("/fr?signin=done");
  expect(signIn).toHaveBeenCalledWith("google-token", "abc123");
});

test.each([
  ["another site posting to us", { ...popup, origin: "https://evil.example" }],
  ["no origin", { ...popup, origin: null }],
  ["no token", { ...popup, fields: {} }],
  ["wrong cross-site value", { ...redirect, csrfCookie: "other" }],
  ["missing cross-site cookie", { ...redirect, csrfCookie: undefined }],
  ["missing cross-site body value", { ...redirect, fields: { credential: "google-token" } }],
])("refused without asking Supabase: %s", async (_, request) => {
  const signIn = accept();
  expect(await handleSignIn(request, signIn)).toMatch(/^\/fr\?signin=closed/);
  expect(signIn).not.toHaveBeenCalled();
});

test("no one-time value left (page open too long, or a token sent again) is stale", async () => {
  const signIn = accept();
  expect(await handleSignIn({ ...popup, cookie: undefined }, signIn)).toBe("/en?signin=stale");
  expect(signIn).not.toHaveBeenCalled();
});

test("an unknown language in the cookie falls back to English", async () => {
  expect(await handleSignIn({ ...popup, cookie: "//evil.example.abc" }, accept())).toBe(
    "/en?signin=done",
  );
});

test("a failed full-page sign-in comes back in full-page mode", async () => {
  const signIn = vi.fn(async () => ({ message: "bad token" }));
  expect(await handleSignIn(redirect, signIn)).toBe("/fr?signin=closed&mode=redirect");
});

test("an unlisted address is told apart from other failures", () => {
  expect(outcomeFor({ message: "not_listed" })).toBe("listed");
  expect(outcomeFor({ message: "x", code: "signup_disabled" })).toBe("listed");
  expect(outcomeFor({ message: "Bad ID token" })).toBe("closed");
  expect(outcomeFor({ message: "fetch failed" })).toBe("closed");
});
