"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { removeFiles } from "@/lib/documents/store";
import { parseBulk } from "@/lib/items/bulk";
import { problemOf, type Problem } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

export type BulkState = { changed: number } | { problem: Problem | "days" | "reminders" };

/** One change to the picked items: all of them or, when one is refused, none. */
export async function bulkChange(locale: string, data: FormData): Promise<BulkState> {
  const bulk = parseBulk(data);
  if (typeof bulk === "string") return { problem: bulk };
  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  // Arguments come from the browser.
  if (!client || !user) redirect(`/${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}`);

  if (bulk.action === "delete" && !(await removeFiles(client, bulk.items).catch(() => false))) return { problem: "failed" };

  const { data: changed, error } = await client.rpc("bulk_change", { p_action: bulk.action, p_items: bulk.items, p_value: bulk.value });
  // Also after a refusal: the list then shows what changed elsewhere.
  revalidatePath("/[locale]/items", "layout");
  revalidatePath("/[locale]/dashboard", "page");
  return error ? { problem: problemOf(error) } : { changed: changed as number };
}
