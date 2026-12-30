"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { MAX_BYTES } from "@/lib/documents/file";
import { attachDocument, removeDocument, type AttachProblem } from "@/lib/documents/store";
import { isId } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

async function signedIn(locale: string) {
  const client = await createClient();
  if (!client || !(await client.auth.getUser()).data.user) {
    redirect(`/${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}`);
  }
  return client;
}

/** Null when attached. */
export async function uploadDocument(locale: string, itemId: string, data: FormData): Promise<AttachProblem | null> {
  // Arguments come from the browser.
  const file = data.get("file");
  if (!isId(itemId) || !(file instanceof File)) return "failed";
  if (file.size > MAX_BYTES) return "too-large";
  const client = await signedIn(locale);
  const problem = await attachDocument(client, itemId, file.name, new Uint8Array(await file.arrayBuffer())).catch(
    () => "failed" as const,
  );
  revalidatePath("/[locale]/items", "layout");
  return problem;
}

export async function deleteDocument(locale: string, id: string): Promise<"failed" | null> {
  if (!isId(id)) return "failed";
  const client = await signedIn(locale);
  const removed = await removeDocument(client, id).catch(() => false);
  revalidatePath("/[locale]/items", "layout");
  return removed ? null : "failed";
}
