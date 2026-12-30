"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { hasLocale } from "next-intl";
import { getTranslations } from "next-intl/server";
import { routing } from "@/i18n/routing";
import { removeFiles } from "@/lib/documents/store";
import { parseNamedSet } from "@/lib/items/items";
import { deleteNamedSet, isId, saveNamedSet, type SetProblem } from "@/lib/items/store";
import { confirms, deleteEverything, saveProfile, signOutAll, signOutHere, type SaveResult } from "@/lib/settings/settings";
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
export async function signOut(locale: string, pushEndpoint?: string): Promise<"failed"> {
  const client = await createClient();
  // This device leaves. A failure does not keep anyone signed in: the browser has already unsubscribed,
  // so the sender finds the address dead and removes it.
  if (typeof pushEndpoint === "string") await client?.rpc("remove_push_device", { p_endpoint: pushEndpoint });
  if (!client || !(await signOutHere(client))) return "failed";
  redirect(`/${known(locale)}`);
}

/** Returns only on failure. */
export async function signOutEverywhere(locale: string): Promise<"failed"> {
  const client = await createClient();
  if (!client || !(await signOutAll(client))) return "failed";
  redirect(`/${known(locale)}`);
}

/** Returns only when nothing was deleted. */
export async function deleteAccount(locale: string, typed: string): Promise<"failed"> {
  const t = await getTranslations({ locale: known(locale), namespace: "settings.leave" });
  // Checked here too, so no stray call deletes an account.
  if (!confirms(typed, t("word"))) return "failed";
  const client = await createClient();
  // The files first: once the account is gone, nobody could remove them.
  if (!client || !(await removeFiles(client).catch(() => false)) || !(await deleteEverything(client))) return "failed";
  redirect(`/${known(locale)}?account=deleted`);
}

/** Null when saved. The database checks whose set the id is. */
export async function saveReminderSet(id: string, data: FormData): Promise<SetProblem | null> {
  const set = parseNamedSet(data);
  if (typeof set === "string") return set;
  const client = await createClient();
  if (!client || !isId(id)) return "failed";
  const problem = await saveNamedSet(client, { id, ...set });
  if (!problem) revalidatePath("/[locale]/(app)/settings", "page");
  return problem;
}

export async function deleteReminderSet(id: string): Promise<SetProblem | null> {
  const client = await createClient();
  if (!client || !isId(id)) return "failed";
  const problem = await deleteNamedSet(client, id);
  if (!problem || problem === "gone") revalidatePath("/[locale]/(app)/settings", "page");
  return problem;
}
