// Every call about attached files. Rows and objects are limited to their owner by the database.
import type { SupabaseClient } from "@supabase/supabase-js";
import { checkFile } from "./file";

export type Document = { id: string; name: string; size: number; created_at: string };
export type AttachProblem = "empty" | "too-large" | "type" | "full" | "storage" | "gone" | "rate" | "failed";

const refusals: Record<string, AttachProblem> = { RN015: "full", RN016: "storage", P0002: "gone", RN004: "rate" };

/** The migration that adds the files has not been run. */
const absent = (error: { code?: string }) => error.code === "PGRST205" || error.code === "42P01";

const bucket = (client: SupabaseClient) => client.storage.from("documents");

async function userId(client: SupabaseClient) {
  return (await client.auth.getUser()).data.user?.id;
}

/** An item's files, and how many of the account's places are taken. Null before the migration. */
export async function readDocuments(client: SupabaseClient, itemId: string) {
  const { data, error } = await client
    .from("documents")
    .select("id,item_id,name,size,created_at,stored_at")
    .order("created_at");
  if (error) {
    if (absent(error)) return null;
    throw error;
  }
  return {
    // An upload that never finished holds a place until the daily sweep.
    used: data.length,
    files: data.filter((row) => row.item_id === itemId && row.stored_at) as Document[],
  };
}

export async function attachDocument(
  client: SupabaseClient,
  itemId: string,
  given: string,
  bytes: Uint8Array,
): Promise<AttachProblem | null> {
  const file = checkFile(given, bytes);
  if (!file.ok) return file.reason;
  const user = await userId(client);
  if (!user) return "failed";
  const { data: id, error } = await client.rpc("reserve_document", {
    p_item_id: itemId,
    p_name: file.name,
    p_type: file.type,
    p_size: file.size,
  });
  if (error) return refusals[error.code] ?? "failed";
  const path = `${user}/${id}`;
  const uploaded = await bucket(client).upload(path, bytes, { contentType: file.type, upsert: false });
  if (!uploaded.error && !(await client.rpc("document_stored", { p_id: id })).error) return null;
  await removeDocument(client, id as string);
  return "failed";
}

/** The object first: a row left behind can be deleted again, an object without a row cannot be seen. */
export async function removeDocument(client: SupabaseClient, id: string): Promise<boolean> {
  const user = await userId(client);
  if (!user) return false;
  if ((await bucket(client).remove([`${user}/${id}`])).error) return false;
  return !(await client.rpc("delete_document", { p_id: id })).error;
}

/**
 * Removes every file, or those of the given items, before the item or the account goes. An item that
 * changed elsewhere keeps its files: its deletion will be refused.
 * shortcut: a deletion refused for another reason has lost the files already; do both in one
 * database call if that happens in use.
 */
export async function removeFiles(client: SupabaseClient, items?: { id: string; version: number }[]): Promise<boolean> {
  let query = client.from("documents").select("id,item_id");
  if (items) query = query.in("item_id", items.map((item) => item.id));
  const { data, error } = await query;
  if (error) return absent(error);
  if (!data.length) return true;
  if (items) {
    const current = await client.from("item_list").select("id,version").in("id", items.map((item) => item.id));
    if (current.error) return false;
    const stale = items.some((item) => current.data.find((row) => row.id === item.id)?.version !== item.version);
    if (stale) return true;
  }
  for (const row of data) if (!(await removeDocument(client, row.id))) return false;
  return true;
}

/** A link that lasts a minute and saves the file under its name instead of opening it. */
export async function downloadLink(client: SupabaseClient, id: string): Promise<string | null> {
  const user = await userId(client);
  if (!user) return null;
  const found = await client.from("documents").select("name").eq("id", id).maybeSingle();
  if (!found.data || (await client.rpc("note_document_download", { p_id: id })).error) return null;
  const { data } = await bucket(client).createSignedUrl(`${user}/${id}`, 60, { download: found.data.name });
  return data?.signedUrl ?? null;
}
