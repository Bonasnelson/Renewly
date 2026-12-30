"use server";

import { revalidatePath } from "next/cache";
import { shownCards } from "@/lib/dashboard/cards";
import { createClient } from "@/lib/supabase/server";

/** False when not saved. Null goes back to every card in the usual order. */
export async function saveCards(chosen: string[] | null): Promise<boolean> {
  const client = await createClient();
  if (!client || !(chosen === null || Array.isArray(chosen))) return false;
  const { error } = await client.rpc("save_dashboard_cards", { p_cards: chosen && shownCards(chosen) });
  if (error) return false;
  revalidatePath("/[locale]/(app)/dashboard", "page");
  return true;
}
