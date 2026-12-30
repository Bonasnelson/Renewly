"use server";

import { createClient } from "@/lib/supabase/server";

/** The new link's secret, or null. It replaces any link there was. Never log it. */
export async function createFeedLink(): Promise<string | null> {
  const client = await createClient();
  if (!client) return null;
  const { data, error } = await client.rpc("create_feed_link");
  return !error && typeof data === "string" ? data : null;
}

export async function removeFeedLink(): Promise<boolean> {
  const client = await createClient();
  return Boolean(client) && !(await client!.rpc("remove_feed_link")).error;
}
