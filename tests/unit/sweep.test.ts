import { describe, expect, it } from "vitest";
import { sweepDocuments } from "@/supabase/functions/send-push/sweep";

const paths = ["00000000-0000-0000-0000-00000000000a/1", "00000000-0000-0000-0000-00000000000a/2"];

function storage(status: number) {
  const calls: { url: string; init: RequestInit }[] = [];
  const send = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return new Response("[]", { status });
  }) as unknown as typeof fetch;
  return { calls, send };
}

describe("the daily sweep of attached files", () => {
  it("removes what the database returns through the Storage API", async () => {
    const { calls, send } = storage(200);
    const asked: string[] = [];
    const rpc = async (name: string) => {
      asked.push(name);
      return paths.map((path) => ({ path }));
    };

    expect(await sweepDocuments(rpc, send, "https://project.example", { apikey: "k" })).toBe(2);

    expect(asked).toEqual(["sweep_documents"]);
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://project.example/storage/v1/object/documents");
    expect(calls[0].init.method).toBe("DELETE");
    expect(calls[0].init.headers).toEqual({ apikey: "k", "Content-Type": "application/json" });
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ prefixes: paths });
  });

  it("calls nothing when there is no file to remove", async () => {
    const { calls, send } = storage(200);
    expect(await sweepDocuments(async () => [], send, "https://project.example", {})).toBe(0);
    expect(calls).toEqual([]);
  });

  it("fails when Storage refuses, so the run is not taken for done", async () => {
    const { send } = storage(403);
    await expect(sweepDocuments(async () => [{ path: paths[0] }], send, "https://project.example", {}))
      .rejects.toThrow("storage: 403");
  });
});
