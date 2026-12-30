/** Removes attached files that no longer have a row. No Deno here, so the tests can load it. */
export async function sweepDocuments(
  rpc: (name: string, body: unknown) => Promise<unknown>,
  send: typeof fetch,
  base: string,
  headers: Record<string, string>,
): Promise<number> {
  const rows = (await rpc("sweep_documents", {})) as { path: string }[];
  if (rows.length === 0) return 0;
  // Through the Storage API: removing only the database row would leave the file.
  const response = await send(`${base}/storage/v1/object/documents`, {
    method: "DELETE",
    headers: { ...headers, "Content-Type": "application/json" },
    body: JSON.stringify({ prefixes: rows.map((row) => row.path) }),
  });
  if (!response.ok) throw new Error(`storage: ${response.status}`);
  return rows.length;
}
