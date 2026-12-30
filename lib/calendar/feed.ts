// The private feed and the single-item download: the same entries, titles and response.
import type { SupabaseClient } from "@supabase/supabase-js";
import en from "@/messages/en/calendar.json";
import fr from "@/messages/fr/calendar.json";
import { isId } from "@/lib/items/store";
import { calendarFile } from "./ics";

/** One entry as read_feed returns it. `id` is the occurrence or the reminder. */
export type FeedEntry = { id: string; kind: "due" | "reminder"; date: string; item_id: string; name: string; kept?: boolean };

export function toCalendar(entries: FeedEntry[], language: string, origin: string, now: Date) {
  const [locale, { kinds, keptWord }] = language === "fr" ? ["fr", fr] : ["en", en];
  return calendarFile(
    entries.map((entry) => ({
      uid: `${entry.kind}-${entry.id}`,
      date: entry.date,
      title: `${entry.name} (${kinds[entry.kind]}${entry.kept ? `, ${keptWord}` : ""})`,
      url: `${origin}/${locale}/items/${entry.item_id}`,
    })),
    now,
  );
}

export const calendarResponse = (body: string, headers: Record<string, string>) =>
  new Response(body, {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "X-Robots-Tag": "noindex", ...headers },
  });

/** The open due date and pending reminders of one of the user's active items, or null. Row rules
 *  keep another user's item out. Throws when it cannot be read. */
export async function itemEntries(client: SupabaseClient, id: string): Promise<FeedEntry[] | null> {
  if (!isId(id)) return null;
  // Self-renewing items move on before anything is read.
  const renewed = await client.rpc("renew_due_items");
  if (renewed.error) throw renewed.error;
  const [item, open] = await Promise.all([
    client.from("item_list").select("name, state").eq("id", id).maybeSingle(),
    client.from("occurrences").select("id, due_date").eq("item_id", id).is("outcome", null).maybeSingle(),
  ]);
  const failed = item.error ?? open.error;
  if (failed) throw failed;
  if (item.data?.state !== "active" || !open.data) return null;
  const reminders = await client
    .from("reminders")
    .select("id, remind_on")
    .eq("occurrence_id", open.data.id)
    .eq("status", "pending");
  if (reminders.error) throw reminders.error;
  const of = { item_id: id, name: item.data.name as string };
  return [
    { ...of, id: open.data.id, kind: "due", date: open.data.due_date },
    ...reminders.data.map((row): FeedEntry => ({ ...of, id: row.id, kind: "reminder", date: row.remind_on })),
  ];
}
