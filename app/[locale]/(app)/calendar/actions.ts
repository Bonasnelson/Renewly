"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { isDate } from "@/lib/items/items";
import { isId, problemOf, type Problem } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

/** Moves this one reminder. Answers why nothing moved, or null. */
export async function moveReminder(locale: string, id: string, date: string): Promise<Problem | null> {
  // Arguments come from the browser.
  if (!isId(id) || !isDate(date)) return "failed";
  const client = await createClient();
  if (!client || !(await client.auth.getUser()).data.user) {
    redirect(`/${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}`);
  }
  const { error } = await client.rpc("move_reminder", { p_reminder_id: id, p_date: date });
  revalidatePath("/[locale]/calendar", "page");
  return error ? problemOf(error) : null;
}
