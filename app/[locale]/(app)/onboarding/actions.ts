"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { saveProfile, type SaveResult } from "@/lib/settings/settings";
import { createClient } from "@/lib/supabase/server";

/** Saves the choices and goes on to the first item. Returns only when nothing was saved. */
export async function finishOnboarding(data: FormData): Promise<SaveResult> {
  const client = await createClient();
  const result = client ? await saveProfile(client, data) : "failed";
  if (result !== "saved") return result;

  // Only a mark that onboarding was seen: a failure must not hold anyone here.
  await client!.rpc("finish_onboarding");
  revalidatePath("/[locale]", "layout");
  // saveProfile has checked the language.
  redirect(`/${String(data.get("language"))}/items/new`);
}

export async function skipOnboarding(locale: string): Promise<void> {
  const client = await createClient();
  await client?.rpc("finish_onboarding");
  redirect(`/${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}/dashboard`);
}
