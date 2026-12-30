// What the dashboard and Analytics show, worked out from figures() and kept_up(). A figure and the
// list it opens are the same array, so their counts cannot differ.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addMonths, type ForecastDate } from "@/lib/forecast/forecast";
import type { Category, DueType } from "@/lib/items/items";

export type FigureItem = {
  id: string;
  name: string;
  category: Category;
  due_type: DueType;
  currency: string;
  cost: number | null;
  yearly_cost: number | null;
  repeats: boolean;
  auto_renew: boolean;
  state: "active" | "paused" | "ended" | "archived";
  status: "overdue" | "due_soon" | "upcoming" | null;
  due_date: string | null;
  days_left: number | null;
  pending_reminders: number;
  cancelled: boolean;
  /** What the open date costs, when it differs in time from today's price. See `withDueCosts`. */
  due_cost?: number | null;
};
export type FigureDate = Required<ForecastDate> & { expected: boolean; kept: boolean };
export type Figures = { today: string; items: FigureItem[]; dates: FigureDate[] };
export type Handled = {
  item_id: string;
  name: string;
  category: Category;
  due_type: DueType;
  currency: string;
  due_date: string;
  outcome: string | null;
  counted: boolean;
  on_time: boolean;
  days_early: number | null;
  reminder_days_before: number | null;
};

export async function readFigures(client: SupabaseClient): Promise<Figures> {
  // Self-renewing items move on before anything is read.
  const renewed = await client.rpc("renew_due_items");
  if (renewed.error) throw renewed.error;
  const { data, error } = await client.rpc("figures");
  if (error) throw error;
  return withDueCosts(data as Figures);
}

/** Puts the open date's own amount on its item: after an introductory price it is not the item's. */
export function withDueCosts<I extends { id: string }, D extends { item_id: string; cost?: number | null; expected: boolean; kept: boolean }>(figures: {
  today: string;
  items: I[];
  dates: D[];
}) {
  const open = new Map(figures.dates.filter((date) => !date.expected && !date.kept).map((date) => [date.item_id, date.cost]));
  return { ...figures, items: figures.items.map((item): I & { due_cost?: number | null } => ({ ...item, due_cost: open.get(item.id) })) };
}

export async function readKeptUp(client: SupabaseClient, from: string, to: string): Promise<Handled[]> {
  const { data, error } = await client.rpc("kept_up", { p_from: from, p_to: to });
  if (error) throw error;
  return data as Handled[];
}

/** Category and due date type apply to every figure. */
export function narrow(figures: Figures, by: { category: string; type: string }): Figures {
  const items = figures.items.filter(
    (item) => (!by.category || item.category === by.category) && (!by.type || item.due_type === by.type),
  );
  const kept = new Set(items.map((item) => item.id));
  return { ...figures, items, dates: figures.dates.filter((date) => kept.has(date.item_id)) };
}

export function groups(items: FigureItem[]) {
  const active = items.filter((item) => item.state === "active");
  const coming = active.filter((item) => item.status !== "overdue" && item.days_left !== null);
  const between = (from: number, to: number) => coming.filter((item) => item.days_left! >= from && item.days_left! <= to);
  return {
    active,
    decide: active.filter((item) => item.status === "overdue" || item.status === "due_soon"),
    overdue: active.filter((item) => item.status === "overdue"),
    due7: between(0, 7),
    due30: between(0, 30),
    due90: between(0, 90),
    to7: between(0, 7),
    to30: between(8, 30),
    to60: between(31, 60),
    to90: between(61, 90),
    later: between(91, Infinity),
    auto: active.filter((item) => item.auto_renew),
    once: active.filter((item) => !item.repeats),
    pending: active.filter((item) => item.pending_reminders > 0),
    noReminder: active.filter((item) => item.pending_reminders === 0),
    noCost: active.filter((item) => item.repeats && item.cost === null),
  };
}
export type Group = keyof ReturnType<typeof groups>;

export const currenciesOf = (items: FigureItem[]) => [...new Set(items.map((item) => item.currency))].sort();

/** The asked currency if the user has it, else their own, else the first one in use. */
export function pickCurrency(items: FigureItem[], asked: unknown, own: string) {
  const all = currenciesOf(items);
  return all.find((currency) => currency === asked) ?? (all.includes(own) ? own : (all[0] ?? own));
}

/** The items with a date from today to `to` in this currency, the ones an amount due is made of. */
export function dueBy({ today, items, dates }: Figures, to: string, currency: string) {
  const ids = new Set(
    dates.filter((date) => date.date >= today && date.date <= to && date.currency === currency).map((date) => date.item_id),
  );
  return items.filter((item) => item.state === "active" && item.status !== "overdue" && ids.has(item.id));
}

// Summed in cents: amounts have two decimals.
const total = (amounts: number[]) => amounts.reduce((sum, amount) => sum + Math.round(amount * 100), 0) / 100;

/** The yearly cost of what repeats and is active, in one currency. */
export function recurring(items: FigureItem[], currency: string) {
  const mine = items.filter((item) => item.state === "active" && item.repeats && item.currency === currency);
  const known = mine.filter((item) => item.yearly_cost !== null);
  const yearly = total(known.map((item) => item.yearly_cost!));
  const categories = [...new Set(known.map((item) => item.category))];
  return {
    yearly,
    monthly: Math.round((yearly / 12) * 100) / 100,
    auto: total(known.filter((item) => item.auto_renew).map((item) => item.yearly_cost!)),
    byCategory: categories
      .map((category) => ({
        category,
        total: total(known.filter((item) => item.category === category).map((item) => item.yearly_cost!)),
      }))
      .sort((a, b) => b.total - a.total),
    largest: [...known].sort((a, b) => b.yearly_cost! - a.yearly_cost!).slice(0, 6),
    unknown: mine.length - known.length,
  };
}

/** What cancelled items cost a year before they ended. */
export const stopped = (items: FigureItem[], currency: string) =>
  total(items.filter((item) => item.cancelled && item.currency === currency).map((item) => item.yearly_cost ?? 0));

/** `apart` are self-renewing dates nobody decided on. No percentage before anything counted. */
export function share(rows: Handled[]) {
  const counted = rows.filter((row) => row.counted);
  const onTime = counted.filter((row) => row.on_time).length;
  return {
    counted: counted.length,
    onTime,
    percent: counted.length ? Math.round((onTime / counted.length) * 100) : null,
    apart: rows.length - counted.length,
  };
}

export function sharesBy(rows: Handled[], key: (row: Handled) => string) {
  return [...new Set(rows.map(key))].sort().map((value) => ({ key: value, ...share(rows.filter((row) => key(row) === value)) }));
}

const timingOf = (days: number | null) =>
  days === null ? "open" : days < 0 ? "late" : days === 0 ? "day" : days <= 7 ? "week" : "early";

/** Counted dates by when they were handled; `open` is still waiting. */
export function timing(rows: Handled[]) {
  const found = { early: 0, week: 0, day: 0, late: 0, open: 0 };
  for (const row of rows) if (row.counted) found[timingOf(row.days_early)] += 1;
  return found;
}

/** The counted rows behind one bar, named "month:2026-11", "timing:late", "reminder:none" and the like. */
export function handledRows(rows: Handled[], pick: string) {
  const [kind, value] = pick.split(":");
  return rows.filter(
    (row) =>
      row.counted &&
      (kind === "month"
        ? row.due_date.slice(0, 7) === value
        : kind === "category"
          ? row.category === value
          : kind === "timing"
            ? timingOf(row.days_early) === value
            : kind === "decision"
              ? (row.outcome ?? "open") === value
              : kind === "reminder" && row.on_time && String(row.reminder_days_before ?? "none") === value),
  );
}

export function decisions(rows: Handled[]) {
  const found = { renewed: 0, cancelled: 0, no_action: 0, open: 0 };
  for (const { counted, outcome } of rows) if (counted) found[(outcome ?? "open") as keyof typeof found] += 1;
  return found;
}

/** The last reminder sent before each on-time action, the earliest first; `null` is none. */
export function lastReminders(rows: Handled[]) {
  const found = new Map<number | null, number>();
  for (const row of rows) {
    if (row.counted && row.on_time) found.set(row.reminder_days_before, (found.get(row.reminder_days_before) ?? 0) + 1);
  }
  return [...found].map(([days, count]) => ({ days, count })).sort((a, b) => (b.days ?? -1) - (a.days ?? -1));
}

export const lookBacks = ["30", "90", "12m"] as const;
export type LookBack = (typeof lookBacks)[number];

/** The first day of the look-back period. "12 months" is this month and the 11 before it. */
export function lookBack(today: string, back: LookBack) {
  if (back === "12m") return addMonths(`${today.slice(0, 7)}-01`, -11);
  return new Date(Date.parse(today) - Number(back) * 86_400_000).toISOString().slice(0, 10);
}

/** The 12 whole months after this one, each with its dates in order. */
export function ahead<D extends ForecastDate>(today: string, dates: D[]) {
  const sorted = [...dates].sort((a, b) => a.date.localeCompare(b.date));
  return Array.from({ length: 12 }, (_, i) => {
    const month = addMonths(`${today.slice(0, 7)}-01`, i + 1).slice(0, 7);
    return { month, dates: sorted.filter((each) => each.date.startsWith(month)) };
  });
}
