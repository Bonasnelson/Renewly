// The calendar page's data: what calendar_entries returns, and how it becomes calendar events.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Category } from "@/lib/items/items";

export type PlanEntry = {
  kind: "due" | "reminder" | "expected" | "contract_end";
  on_date: string;
  item_id: string;
  name: string;
  category: Category;
  reminder_id: string | null;
  /** A self-renewing item's date, kept before it passed. */
  kept?: boolean;
};

export const addDays = (date: string, days: number) =>
  new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);

/** The days the calendar can show: two months back and the 24 months of expected dates. */
// shortcut: an overdue date older than two months shows only in the list; page the reads if people miss it.
export const calendarRange = (today: string) => ({ from: addDays(today, -62), to: addDays(today, 735) });

export async function readEntries(client: SupabaseClient, from: string, to: string): Promise<PlanEntry[]> {
  // Self-renewing items move on before anything is read.
  const renewed = await client.rpc("renew_due_items");
  if (renewed.error) throw renewed.error;
  const { data, error } = await client.rpc("calendar_entries", { p_from: from, p_to: to });
  if (error) throw error;
  return data as PlanEntry[];
}

export function toEvents(entries: PlanEntry[], category: string) {
  return entries
    .filter((entry) => !category || entry.category === category)
    .map((entry) => ({
      id: entry.reminder_id ?? `${entry.kind}-${entry.item_id}-${entry.on_date}`,
      title: entry.name,
      start: entry.on_date,
      allDay: true,
      // Only a reminder moves: a due date is a fact, an expected one does not exist yet.
      editable: entry.kind === "reminder",
      extendedProps: { entry },
    }));
}
