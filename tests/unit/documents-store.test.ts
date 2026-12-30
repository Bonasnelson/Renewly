import { describe, expect, it } from "vitest";
import { attachDocument, readDocuments, removeFiles } from "@/lib/documents/store";

const pdf = new TextEncoder().encode("%PDF-1.7 made up");

/** Records what is asked of the database and of storage, in order. */
function fake({ uploadError = false, removeError = false, missing = false, rows = [] as object[] } = {}) {
  const calls: string[] = [];
  const query = {
    select: () => query,
    order: () => query,
    in: () => query,
    then: (done: (value: object) => void) =>
      done(missing ? { data: null, error: { code: "PGRST205" } } : { data: rows, error: null }),
  };
  const client = {
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    from: () => query,
    rpc: async (name: string) => (calls.push(name), { data: "d1", error: null }),
    storage: {
      from: () => ({
        upload: async (path: string) => (calls.push(`upload ${path}`), { error: uploadError ? {} : null }),
        remove: async (paths: string[]) => (calls.push(`remove ${paths}`), { error: removeError ? {} : null }),
      }),
    },
  };
  return { client: client as never, calls };
}

describe("attached files", () => {
  it("reserves, uploads to the reserved place, then marks it stored", async () => {
    const { client, calls } = fake();
    expect(await attachDocument(client, "i1", "a.pdf", pdf)).toBeNull();
    expect(calls).toEqual(["reserve_document", "upload u1/d1", "document_stored"]);
  });

  it("gives the reservation up when the upload fails", async () => {
    const { client, calls } = fake({ uploadError: true });
    expect(await attachDocument(client, "i1", "a.pdf", pdf)).toBe("failed");
    expect(calls).toEqual(["reserve_document", "upload u1/d1", "remove u1/d1", "delete_document"]);
  });

  it("asks nothing of the database for a file that is not allowed", async () => {
    const { client, calls } = fake();
    expect(await attachDocument(client, "i1", "a.pdf", new TextEncoder().encode("<html>"))).toBe("type");
    expect(calls).toEqual([]);
  });

  it("keeps the row of a file it could not remove", async () => {
    const { client, calls } = fake({ removeError: true, rows: [{ id: "d1", item_id: "i1", stored_at: "x" }] });
    expect(await removeFiles(client)).toBe(false);
    expect(calls).toEqual(["remove u1/d1"]);
  });

  it("is absent, and in nobody's way, before the database has it", async () => {
    const { client } = fake({ missing: true });
    expect(await readDocuments(client, "i1")).toBeNull();
    expect(await removeFiles(client)).toBe(true);
  });
});
