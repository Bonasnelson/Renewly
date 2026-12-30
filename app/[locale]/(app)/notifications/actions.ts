"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { isId } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

async function signedIn(locale: string) {
  const known = hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;
  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  if (!client || !user) redirect(`/${known}`);
  return { client, known };
}

/** Marks the entry read, then opens its item. The database limits both to the user's own rows. */
export async function openNotification(locale: string, id: string, itemId: string) {
  const { client, known } = await signedIn(locale);
  if (!isId(id) || !isId(itemId)) redirect(`/${known}/notifications`);
  await client.rpc("mark_notification_read", { p_id: id });
  revalidatePath("/[locale]", "layout");
  redirect(`/${known}/items/${itemId}`);
}

export async function markAllRead(locale: string) {
  const { client } = await signedIn(locale);
  await client.rpc("mark_all_notifications_read");
  revalidatePath("/[locale]", "layout");
}
