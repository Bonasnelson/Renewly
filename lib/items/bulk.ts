// What the bar under the items list sends, checked before the database checks it again.
import { reminderDays } from "@/lib/settings/settings";
import { categories } from "./items";

export const bulkActions = ["category", "reminders", "move_dates", "archive", "delete"] as const;
export type BulkAction = (typeof bulkActions)[number];

export type Bulk = {
  action: BulkAction;
  items: { id: string; version: number }[];
  value: string | number | { days_before: number; time?: string }[] | null;
};

const picked = /^([\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}):([1-9]\d{0,8})$/i;

/** "days" and "reminders" name the typed value to correct; "failed" is a call the screen never makes. */
export function parseBulk(data: FormData): Bulk | "days" | "reminders" | "failed" {
  const text = (name: string) => String(data.get(name) ?? "").trim();
  const action = bulkActions.find((one) => one === data.get("action"));
  const matches = data.getAll("item").map((one) => picked.exec(String(one)));
  const items = matches.flatMap((match) => (match ? [{ id: match[1], version: Number(match[2]) }] : []));
  if (!action || items.length !== matches.length || items.length < 1 || items.length > 100) return "failed";
  if (new Set(items.map((item) => item.id)).size !== items.length) return "failed";

  if (action === "category") {
    const category = categories.find((one) => one === text("category"));
    return category ? { action, items, value: category } : "failed";
  }
  if (action === "move_dates") {
    const days = /^-?\d{1,4}$/.test(text("days")) ? Number(text("days")) : 0;
    return days && Math.abs(days) <= 3650 ? { action, items, value: days } : "days";
  }
  if (action === "reminders") {
    const time = text("time");
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "failed";
    const days = reminderDays(text("reminder_days"));
    if (!days?.length) return "reminders";
    return { action, items, value: days.map((days_before) => ({ days_before, ...(time && { time }) })) };
  }
  return { action, items, value: null };
}
