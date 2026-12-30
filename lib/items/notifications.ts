import type { SupabaseClient } from "@supabase/supabase-js";

export type Notification = {
  id: string;
  item_id: string;
  kind: "reminder" | "due_today" | "overdue" | "price_rise";
  created_at: string;
  read_at: string | null;
  name: string;
};

export const listed = 50;

/** The newest entries, each with the name of its item. */
export async function listNotifications(client: SupabaseClient): Promise<Notification[]> {
  const { data, error } = await client
    .from("notifications")
    .select("id, item_id, kind, created_at, read_at")
    .order("created_at", { ascending: false })
    .limit(listed);
  if (error) throw error;
  const rows = data as Omit<Notification, "name">[];
  if (rows.length === 0) return [];
  const items = await client.from("item_list").select("id, name").in("id", [...new Set(rows.map((row) => row.item_id))]);
  if (items.error) throw items.error;
  const names = new Map((items.data as { id: string; name: string }[]).map((item) => [item.id, item.name]));
  return rows.map((row) => ({ ...row, name: names.get(row.item_id) ?? "" }));
}

/** 0 also when it cannot be read: the badge must never break a page. */
export async function unreadCount(client: SupabaseClient): Promise<number> {
  const { count } = await client.from("notifications").select("id", { count: "exact" }).is("read_at", null).limit(1);
  return count ?? 0;
}
