import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { guard } from "@/lib/auth/guard";

const now = () => Math.floor(Date.now() / 1000);
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const user = { id: "00000000-0000-0000-0000-000000000001", email: "sample@example.com" };

function session(expiresIn: number) {
  const exp = now() + expiresIn;
  const token = `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub: user.id, exp })}.${"s".repeat(43)}`;
  return { access_token: token, refresh_token: "r1", expires_at: exp, expires_in: expiresIn, token_type: "bearer", user };
}

const visit = (path: string, signedIn?: object) =>
  guard(
    new NextRequest(`https://renewly.example${path}`, {
      headers: signedIn ? { cookie: `sb-abc-auth-token=${encodeURIComponent(JSON.stringify(signedIn))}` } : {},
    }),
    () => NextResponse.next(), // the language routing, which has its own library
  );
const redirect = (response: Response) => response.headers.get("location");

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://abc.supabase.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_fake");
  // Supabase is the only thing faked: it knows the user and renews sessions.
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    Response.json(String(input).includes("/auth/v1/token") ? session(3600) : user),
  );
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

test.each([
  ["/fr/items", "https://renewly.example/fr?next=%2Ffr%2Fitems"],
  ["/en/settings?tab=a", "https://renewly.example/en?next=%2Fen%2Fsettings%3Ftab%3Da"],
])("signed out on %s goes to sign-in and keeps the way back", async (path, expected) => {
  const response = await visit(path);
  expect(redirect(response)).toBe(expected);
  expect(response.headers.get("cache-control")).toContain("no-store");
});

test.each(["/en", "/fr/privacy"])("signed out, %s stays open", async (path) => {
  expect(redirect(await visit(path))).toBeNull();
});

test("signed in, a private page opens and is not stored", async () => {
  const response = await visit("/en/items", session(3600));
  expect(redirect(response)).toBeNull();
  expect(response.headers.get("cache-control")).toContain("no-store");
});

test("an expired session is renewed and the new cookie is sent back, out of scripts' reach", async () => {
  const response = await visit("/en/items", session(-60));
  expect(redirect(response)).toBeNull();
  const cookie = response.cookies.get("sb-abc-auth-token");
  expect(cookie?.value).toBeTruthy();
  expect(cookie?.httpOnly).toBe(true);
});

test("without the project's variables private pages stay closed", async () => {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "");
  expect(redirect(await visit("/en/items"))).toContain("/en?next=");
});
