import { afterEach, expect, test, vi } from "vitest";
import config from "@/next.config";

async function headersFor(mode: string) {
  vi.stubEnv("NODE_ENV", mode);
  const rules = await config.headers!();
  const all = rules.find((rule) => rule.source === "/(.*)")!;
  return new Map(all.headers.map((h) => [h.key, h.value]));
}

function directives(csp: string) {
  return new Map(csp.split(";").map((part) => {
    const [name, ...values] = part.trim().split(" ");
    return [name, values];
  }));
}

afterEach(() => vi.unstubAllEnvs());

test("production policy allows Google sign-in and no eval", async () => {
  const csp = directives((await headersFor("production")).get("Content-Security-Policy")!);
  expect(csp.get("script-src")).toContain("https://accounts.google.com/gsi/client");
  expect(csp.get("script-src")).not.toContain("'unsafe-eval'");
  expect(csp.get("style-src")).toContain("https://accounts.google.com/gsi/style");
  expect(csp.get("frame-src")).toContain("https://accounts.google.com/gsi/");
  expect(csp.get("connect-src")).toContain("https://accounts.google.com/gsi/");
  expect(csp.get("default-src")).toEqual(["'self'"]);
  expect(csp.get("object-src")).toEqual(["'none'"]);
  expect(csp.get("frame-ancestors")).toEqual(["'none'"]);
});

test("the bot check may load its script and frame, and nothing more", async () => {
  const csp = directives((await headersFor("production")).get("Content-Security-Policy")!);
  const turnstile = "https://challenges.cloudflare.com";
  expect([...csp].filter(([, values]) => values.includes(turnstile)).map(([name]) => name)).toEqual(["script-src", "frame-src"]);
});

test("other headers", async () => {
  const headers = await headersFor("production");
  expect(headers.get("X-Content-Type-Options")).toBe("nosniff");
  expect(headers.get("X-Frame-Options")).toBe("DENY");
  expect(headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  expect(headers.get("Cross-Origin-Opener-Policy")).toBe("same-origin-allow-popups");
});

test("development allows eval, and Google on http://localhost", async () => {
  const headers = await headersFor("development");
  expect(directives(headers.get("Content-Security-Policy")!).get("script-src")).toContain("'unsafe-eval'");
  expect(headers.get("Referrer-Policy")).toBe("no-referrer-when-downgrade");
});
