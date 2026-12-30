// Price history and recorded payments of one item. A payment moves no date.
import type { SupabaseClient } from "@supabase/supabase-js";
import { isDate, parseCost } from "./items";
import { isId, problemOf, type Problem } from "./store";

export type PriceChange = { id: number; cost: number | null; currency: string; changed_on: string };
export type Payment = { occurrence_id: string; amount: number; currency: string; paid_on: string };
export type Money = { prices: PriceChange[]; dates: { id: string; due_date: string }[]; payments: Payment[] };

/** Newest first, each with the change in whole percent where the two prices can be compared. */
export function priceHistory(changes: PriceChange[]) {
  return [...changes]
    .sort((a, b) => a.id - b.id)
    .map((change, at, all) => {
      const before = all[at - 1];
      const percent =
        before?.cost && change.cost !== null && before.currency === change.currency ? Math.round(((change.cost - before.cost) / before.cost) * 100) : null;
      return { ...change, percent };
    })
    .reverse();
}

type Priced = { id: string; cost: number | null; due_cost?: number | null; currency: string; state: string };
type Occurrence = { item_id: string; due_date: string; outcome: string | null; cost: number | null; currency: string | null };
type Paid = { item_id: string; amount: number; currency: string; paid_on: string };

/**
 * What was due each month beside what the user says they paid, for the items given, in one currency.
 * A closed date keeps the price it had; an open one takes its own. Null where nothing is known.
 */
export function monthlySpending(items: Priced[], occurrences: Occurrence[], payments: Paid[], currency: string) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const months = new Map<string, { due: number; paid: number; hasDue: boolean; hasPaid: boolean }>();
  const of = (date: string) => {
    const month = date.slice(0, 7);
    let found = months.get(month);
    if (!found) months.set(month, (found = { due: 0, paid: 0, hasDue: false, hasPaid: false }));
    return found;
  };
  let unknown = 0;
  for (const each of occurrences) {
    const item = byId.get(each.item_id);
    if (!item || each.outcome === "cancelled" || each.outcome === "no_action" || (!each.outcome && item.state !== "active")) continue;
    const cost = each.outcome ? each.cost : item.due_cost === undefined ? item.cost : item.due_cost;
    if (cost === null) unknown += 1;
    else if ((each.outcome ? each.currency : item.currency) === currency) {
      const month = of(each.due_date);
      month.due += Math.round(cost * 100); // in cents, so sums stay exact
      month.hasDue = true;
    }
  }
  for (const each of payments) {
    if (!byId.has(each.item_id) || each.currency !== currency) continue;
    const month = of(each.paid_on);
    month.paid += Math.round(each.amount * 100);
    month.hasPaid = true;
  }
  return {
    months: [...months]
      .sort(([a], [b]) => b.localeCompare(a))
      .map(([month, { due, paid, hasDue, hasPaid }]) => ({ month, due: hasDue ? due / 100 : null, paid: hasPaid ? paid / 100 : null })),
    unknown,
  };
}

/** Every row of a query: the API gives at most 1000 at a time. */
async function all<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error } = await page(rows.length, rows.length + 999);
    if (error) throw error;
    rows.push(...(data as T[]));
    if ((data as T[]).length < 1000) return rows;
  }
}

/** The dates due and the payments made between two days, both included. */
export async function readSpending(client: SupabaseClient, from: string, to: string) {
  const [occurrences, payments] = await Promise.all([
    all<Occurrence>((start, end) =>
      client.from("occurrences").select("item_id, due_date, outcome, cost, currency").gte("due_date", from).lte("due_date", to).order("id").range(start, end),
    ),
    all<Paid>((start, end) =>
      client.from("payments").select("item_id, amount, currency, paid_on").gte("paid_on", from).lte("paid_on", to).order("occurrence_id").range(start, end),
    ),
  ]);
  return { occurrences, payments };
}

/** The payment form, or what is wrong with it. */
export function parsePayment(data: FormData, today: string): { occurrence: string; amount: number; paidOn: string } | "amount" | "date" | "failed" {
  const occurrence = data.get("occurrence");
  if (!isId(occurrence)) return "failed";
  const amount = parseCost(String(data.get("amount") ?? ""));
  if (typeof amount !== "number") return "amount";
  const paidOn = String(data.get("paid_on") ?? "");
  if (!isDate(paidOn) || paidOn > today) return "date";
  return { occurrence, amount, paidOn };
}

export async function readMoney(client: SupabaseClient, itemId: string): Promise<Money> {
  const [prices, dates, payments] = await Promise.all([
    client.from("price_changes").select("id, cost, currency, changed_on").eq("item_id", itemId).order("id"),
    client.from("occurrences").select("id, due_date").eq("item_id", itemId).order("due_date", { ascending: false }).limit(24),
    client.from("payments").select("occurrence_id, amount, currency, paid_on").eq("item_id", itemId),
  ]);
  const failed = prices.error ?? dates.error ?? payments.error;
  if (failed) throw failed;
  return { prices: prices.data as PriceChange[], dates: dates.data as Money["dates"], payments: payments.data as Payment[] };
}

export async function recordPayment(client: SupabaseClient, occurrence: string, amount: number, paidOn: string): Promise<Problem | null> {
  const { error } = await client.rpc("record_payment", { p_occurrence_id: occurrence, p_amount: amount, p_paid_on: paidOn });
  return error ? problemOf(error) : null;
}

export async function removePayment(client: SupabaseClient, occurrence: string): Promise<Problem | null> {
  const { error } = await client.rpc("remove_payment", { p_occurrence_id: occurrence });
  return error ? problemOf(error) : null;
}
