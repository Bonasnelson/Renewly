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

const pathOf = (row: { id: string; user_id: string }) => `${row.user_id}/${row.id}`;

/**
 * Deletes items, then their files: a refused deletion loses nothing. The places are read first, as
 * the rows go with the items. A file left behind has no row, and the daily sweep removes it.
 */
export async function deleteWithFiles<T>(
  client: SupabaseClient,
  items: string[],
  deletion: () => PromiseLike<T>,
  refused: (result: T) => unknown,
): Promise<T> {
  const { data } = await client.from("documents").select("id,user_id").in("item_id", items);
  const result = await deletion();
  if (data?.length && !refused(result)) await bucket(client).remove(data.map(pathOf));
  return result;
}

/** Every file, before the account goes: nobody could remove them afterwards. */
export async function removeFiles(client: SupabaseClient): Promise<boolean> {
  const { data, error } = await client.from("documents").select("id,user_id");
  if (error) return absent(error);
  return !data.length || !(await bucket(client).remove(data.map(pathOf))).error;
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
