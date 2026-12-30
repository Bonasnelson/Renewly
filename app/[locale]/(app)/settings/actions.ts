"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { routing } from "@/i18n/routing";
import { saveProfile, signOutHere, type SaveResult } from "@/lib/settings/settings";
import { createClient } from "@/lib/supabase/server";

// Arguments come from the browser: the page's language is checked before it goes into a path.
const known = (locale: string) =>
  hasLocale(routing.locales, locale) ? locale : routing.defaultLocale;

export async function saveSettings(locale: string, data: FormData): Promise<SaveResult> {
  const client = await createClient();
  const result = client ? await saveProfile(client, data) : "failed";
  if (result === "signed-out") redirect(`/${known(locale)}`);

  if (result === "saved") {
    // The layout holds the theme.
    revalidatePath("/[locale]", "layout");
    // saveProfile has checked the language.
    const language = String(data.get("language"));
    if (language !== locale) redirect(`/${language}/settings?saved`);
  }
  return result;
}

/** Returns only on failure. */
export async function signOut(locale: string): Promise<"failed"> {
  const client = await createClient();
  if (!client || !(await signOutHere(client))) return "failed";
  redirect(`/${known(locale)}`);
}
