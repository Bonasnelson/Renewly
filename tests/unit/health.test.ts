import { afterEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";

// The database answers each function by name; a name that is absent is a function not there.
function database(answers: Record<string, unknown>) {
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://project.example");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "sb_publishable_made_up");
  vi.stubGlobal("fetch", async (url: string) => {
    const name = new URL(url).pathname.split("/").pop()!;
    return name in answers
      ? Response.json(answers[name])
      : Response.json({ code: "PGRST202", message: "not found" }, { status: 404 });
  });
}

describe("the health address", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("says when the space for files is used up, and stays 200", async () => {
    database({ health: "ok", storage_full: true });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok", storage: "full" });
  });

  it("says when there is space", async () => {
    database({ health: "ok", storage_full: false });
    expect(await (await GET()).json()).toEqual({ status: "ok", storage: "ok" });
  });

  it("says nothing of files before the attachments migration", async () => {
    database({ health: "ok" });
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });
});
