import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestError } from "@/instrumentation";

// Keeps what would have gone to the database.
function database() {
  const sent: { path: string; body: unknown }[] = [];
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_made_up");
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "0123456789abcdef0123456789abcdef01234567");
  vi.stubGlobal("fetch", async (url: string, init: { body: string }) => {
    sent.push({ path: new URL(url).pathname, body: JSON.parse(init.body) });
    return new Response(null, { status: 204 });
  });
  return sent;
}

const request = { path: "/api/feed/made-up-secret?x=a@example.com", method: "GET", headers: {} };

function context(routePath: string) {
  return {
    routerKind: "App Router",
    routePath,
    routeType: "render",
    revalidateReason: undefined,
  } as const;
}

describe("a server fault", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is recorded as its kind, route and version, never its message or address", async () => {
    const sent = database();
    await onRequestError(
      new TypeError("could not save Passport for a@example.com"),
      request,
      context("/app/[locale]/(app)/items/[id]/page"),
    );
    expect(sent).toEqual([
      {
        path: "/rest/v1/rpc/report_error",
        body: { p_type: "TypeError", p_page: "/[locale]/items/[id]", p_version: "0123456789ab" },
      },
    ]);
  });

  it("names a route handler by its file pattern, so a secret in the address stays out", async () => {
    const sent = database();
    await onRequestError(new Error("x"), request, context("/app/api/feed/[secret]/route"));
    expect(sent[0].body).toMatchObject({ p_page: "/api/feed/[secret]" });
  });

  it("still records a fault the database would otherwise refuse", async () => {
    const sent = database();
    const odd = Object.assign(new Error("x"), { name: "Failed for a@example.com" });
    await onRequestError(odd, request, context("/app/[...rest]/page"));
    await onRequestError("a thrown string", request, context("/app/[locale]/page"));
    expect(sent.map((report) => report.body)).toMatchObject([
      { p_type: "Error", p_page: "/" },
      { p_type: "Error", p_page: "/[locale]" },
    ]);
  });

  it("does not fail the request when the database cannot be reached", async () => {
    database();
    vi.stubGlobal("fetch", async () => {
      throw new TypeError("network");
    });
    await expect(
      onRequestError(new Error("x"), request, context("/app/[locale]/page")),
    ).resolves.toBeUndefined();
  });
});
