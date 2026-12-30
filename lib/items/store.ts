// Every database call of the item screens. Row rules limit each read to the signed-in user.
import type { SupabaseClient } from "@supabase/supabase-js";
import { pageSize, type Category, type DueType, type Filters, type ItemInput, type NamedSet, type ReminderSets, type Unit } from "./items";

export type Item = {
  id: string;
  name: string;
  category: Category;
  due_type: DueType;
  description: string;
  notes: string;
  cost: number | null;
  currency: string;
  recurrence_unit: Unit | null;
  recurrence_interval: number | null;
  auto_renew: boolean;
  version: number;
  due_date: string;
  notice_days: number | null;
  contract_end: string | null;
  free_trial: boolean;
  intro_ends: string | null;
  price_after: number | null;
  /** The due date less the notice period; the database works it out. */
  cancel_by: string | null;
  paused_at: string | null;
  cancel_requested_at: string | null;
  provider: string | null;
  cancel_steps: string | null;
  cancel_url: string | null;
  /** The user's own level; empty when it is worked out. */
  risk_override: "low" | "medium" | "high" | null;
  custom_category_id: string | null;
  state: "active" | "paused" | "ended" | "archived";
  status: "overdue" | "due_soon" | "upcoming" | null;
};

export type Profile = { timezone: string; currency: string; reminderTime: string; sets: ReminderSets };

export type SavedReminder = { id: string; status: "pending" | "stopped"; source: "rule" | "chosen" | "snooze"; remind_on: string; remind_at: string };
export type ItemDetails = { item: Item; rules: { days_before: number; remind_at: string }[]; reminders: SavedReminder[] };

export type Problem =
  | "gone"
  | "changed"
  | "activeLimit"
  | "totalLimit"
  | "rate"
  | "reminderCount"
  | "reminderPast"
  | "reminderLate"
  | "state"
  | "failed";

const problems: Record<string, Problem> = {
  P0002: "gone",
  RN001: "changed",
  RN002: "activeLimit",
  RN003: "totalLimit",
  RN004: "rate",
  RN005: "reminderCount",
  RN006: "state",
  RN007: "reminderPast",
  RN008: "reminderLate",
};
export const problemOf = (error: { code?: string }): Problem => problems[error.code ?? ""] ?? "failed";

/** Self-renewing items move on before anything is read, until the reminder job does it. */
async function renewDue(client: SupabaseClient) {
  const { error } = await client.rpc("renew_due_items");
  if (error) throw error;
}

/** One page of the list. Throws when it cannot be read. */
export async function listItems(client: SupabaseClient, filters: Filters) {
  await renewDue(client);
  const { q, category, type, status, sort, page } = filters;
  let query = client.from("item_list").select("*", { count: "exact" });
  if (status === "paused" || status === "ended" || status === "archived") query = query.eq("state", status);
  else query = query.eq("state", "active");
  if (status === "overdue" || status === "due_soon" || status === "upcoming") query = query.eq("status", status);
  if (category) query = query.eq("category", category);
  if (type) query = query.eq("due_type", type);
  // Typed % and _ are searched for, not treated as wildcards; PostgREST reads * as %.
  if (q) query = query.ilike("name", `%${q.replace(/[\\%_]/g, "\\$&").replaceAll("*", "_")}%`);
  if (sort === "name") query = query.order("name");
  else if (sort === "cost") query = query.order("cost", { ascending: false, nullsFirst: false });
  const from = (page - 1) * pageSize;
  const { data, count, error } = await query.order("due_date").order("id").range(from, from + pageSize - 1);
  // A page past the end, for example after a delete.
  if (error?.code === "PGRST103") return { items: [] as Item[], total: 0 };
  if (error) throw error;
  return { items: data as Item[], total: count ?? 0 };
}

export async function readProfile(client: SupabaseClient): Promise<Profile> {
  const { data, error } = await client
    .from("profiles")
    .select("timezone, currency, reminder_time, reminder_days_documents, reminder_days_long, reminder_days_short")
    .maybeSingle();
  if (error || !data) throw error ?? new Error("no profile");
  return {
    timezone: data.timezone,
    currency: data.currency,
    reminderTime: data.reminder_time.slice(0, 5),
    sets: { documents: data.reminder_days_documents, long: data.reminder_days_long, short: data.reminder_days_short },
  };
}

/** Null when there is no such item for this user. */
export async function readItem(client: SupabaseClient, id: string): Promise<ItemDetails | null> {
  if (!isId(id)) return null;
  await renewDue(client);
  const [item, rules, open] = await Promise.all([
    client.from("item_list").select("*").eq("id", id).maybeSingle(),
    client.from("reminder_rules").select("days_before, remind_at").eq("item_id", id).order("days_before", { ascending: false }),
    client.from("occurrences").select("id").eq("item_id", id).is("outcome", null).maybeSingle(),
  ]);
  const failed = item.error ?? rules.error ?? open.error;
  if (failed) throw failed;
  if (!item.data) return null;
  let reminders: SavedReminder[] = [];
  if (open.data) {
    const { data, error } = await client
      .from("reminders")
      .select("id, status, source, remind_on, remind_at")
      .eq("occurrence_id", open.data.id)
      .in("status", ["pending", "stopped"])
      .order("remind_on")
      .order("remind_at");
    if (error) throw error;
    reminders = data as SavedReminder[];
  }
  return { item: item.data as Item, rules: rules.data ?? [], reminders };
}

export const isId = (id: unknown): id is string =>
  typeof id === "string" && /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(id);

export async function suggestNextDate(
  client: SupabaseClient,
  item: Pick<ItemInput, "p_due_date" | "p_recurrence_unit" | "p_recurrence_interval">,
): Promise<string> {
  const { data, error } = await client.rpc("suggest_next_date", {
    p_due_date: item.p_due_date,
    p_recurrence_unit: item.p_recurrence_unit,
    p_recurrence_interval: item.p_recurrence_interval,
  });
  if (error) throw error;
  return data as string;
}

/** `version` null adds the item under an id made by the browser, so a second press adds nothing. */
export async function saveItem(
  client: SupabaseClient,
  id: string,
  version: number | null,
  item: ItemInput,
  anchorDay: number | null,
): Promise<Problem | null> {
  const { error } =
    version === null
      ? await client.rpc("add_item", { p_id: id, ...item, p_anchor_day: anchorDay })
      : await client.rpc("edit_item", { p_id: id, p_version: version, ...item });
  return error ? problemOf(error) : null;
}

export async function changeItem(
  client: SupabaseClient,
  action: "archive_item" | "restore_item" | "delete_item",
  id: string,
  version: number,
): Promise<Problem | null> {
  const { error } = await client.rpc(action, { p_id: id, p_version: version });
  return error ? problemOf(error) : null;
}

export const outcomeCalls = {
  renewed: "renew_item",
  cancelled: "cancel_item",
  no_action: "skip_item",
  correct: "correct_last_action",
  pause: "pause_item",
  resume: "resume_item",
  pending: "set_cancel_pending",
  withdraw: "set_cancel_pending",
  reactivate: "reactivate_item",
};
export type Outcome = keyof typeof outcomeCalls;

export type ItemEvent = {
  id: number;
  type: "created" | "edited" | "date_changed" | "cost_changed" | "renewed" | "cancelled" | "no_action" | "auto_renewed" | "corrected" | "archived" | "restored" | "paused" | "resumed" | "cancel_requested" | "cancel_withdrawn" | "reactivated";
  details: { due_date?: string; from?: string | number | null; to?: string | number | null; currency?: string };
  at: string;
  corrected_at: string | null;
};

export async function readHistory(client: SupabaseClient, id: string): Promise<ItemEvent[]> {
  const { data, error } = await client
    .from("item_events")
    .select("id, type, details, at, corrected_at")
    .eq("item_id", id)
    .order("id", { ascending: false });
  if (error) throw error;
  return data as ItemEvent[];
}

/** The item's new version, or why it was refused. */
export async function recordOutcome(
  client: SupabaseClient,
  outcome: Outcome,
  id: string,
  version: number,
  /** What the call takes besides the item and its version. */
  extra?: Record<string, string | number | boolean | null>,
): Promise<{ version: number } | { problem: Problem }> {
  const { data, error } = await client.rpc(outcomeCalls[outcome], { p_id: id, p_version: version, ...extra });
  return error ? { problem: problemOf(error) } : { version: data as number };
}

/** Snooze the item, or with a reminder id move that reminder. No time keeps the usual one. */
export async function changeReminder(
  client: SupabaseClient,
  itemId: string,
  reminderId: string | null,
  date: string,
  time: string | null,
  allFuture: boolean,
): Promise<Problem | null> {
  const { error } = reminderId
    ? await client.rpc("move_reminder", { p_reminder_id: reminderId, p_date: date, p_time: time, p_all_future: allFuture })
    : await client.rpc("snooze_reminder", { p_item_id: itemId, p_date: date, p_time: time });
  return error ? problemOf(error) : null;
}

export async function readNamedSets(client: SupabaseClient): Promise<NamedSet[]> {
  const { data, error } = await client.from("reminder_sets").select("id, name, days, remind_at").order("name");
  if (error) throw error;
  return data.map(({ id, name, days, remind_at }) => ({ id, name, days, time: remind_at?.slice(0, 5) ?? null }));
}

/** What the copy on this device holds: the active items, never their notes. */
export async function readOfflineItems(client: SupabaseClient) {
  await renewDue(client);
  const { data, error } = await client.from("item_list").select("name, due_date, cost, currency").eq("state", "active").order("due_date");
  if (error) throw error;
  return data.map(({ name, due_date, cost, currency }) => ({ name, due_date, cost, currency }));
}

export type SetProblem = "name" | "days" | "taken" | "limit" | "gone" | "rate" | "failed";

const setProblems: Record<string, SetProblem> = { RN010: "limit", "23505": "taken", P0002: "gone", RN004: "rate" };
const setProblem = (error: { code?: string } | null) => (error ? (setProblems[error.code ?? ""] ?? "failed") : null);

/** Adds the set, or changes the one with this id. */
export async function saveNamedSet(client: SupabaseClient, set: NamedSet): Promise<SetProblem | null> {
  const { error } = await client.rpc("save_reminder_set", { p_id: set.id, p_name: set.name, p_days: set.days, p_time: set.time });
  return setProblem(error);
}

export async function deleteNamedSet(client: SupabaseClient, id: string): Promise<SetProblem | null> {
  const { error } = await client.rpc("delete_reminder_set", { p_id: id });
  return setProblem(error);
}
