// How pressing an item is, how ready the list is, and the days where much falls due at once.
import type { Category } from "@/lib/items/items";
import type { FigureItem } from "./figures";

export const levels = ["low", "medium", "high"] as const;
export type Level = (typeof levels)[number];
export type Reason = "overdue" | "soon" | "noReminder" | "important" | "chosen";

/** Missing one of these has legal or insurance consequences. */
const important: Category[] = ["personal_documents", "insurance", "vehicle_documents"];

/**
 * Overdue is high. Otherwise one point each for due within 30 days, no reminder ahead and an
 * important category: none is low, one medium, two or more high. The user's own level wins.
 */
export function riskLevel(
  item: Pick<FigureItem, "state" | "status" | "days_left" | "pending_reminders" | "category">,
  chosen?: Level | null,
): { level: Level; reasons: Reason[] } | null {
  if (item.state !== "active") return null;
  if (chosen) return { level: chosen, reasons: ["chosen"] };
  if (item.status === "overdue") return { level: "high", reasons: ["overdue"] };
  const reasons: Reason[] = [];
  if (item.days_left !== null && item.days_left <= 30) reasons.push("soon");
  if (item.pending_reminders === 0) reasons.push("noReminder");
  if (important.includes(item.category)) reasons.push("important");
  return { level: levels[Math.min(reasons.length, 2)], reasons };
}

export type Missing = "overdue" | "noReminder" | "noCost";

/** The share of active items with a reminder ahead, not overdue and with a known cost. */
export function readiness(items: FigureItem[]) {
  const active = items.filter((item) => item.state === "active");
  const lacking = active
    .map((item) => ({
      item,
      missing: [
        item.status === "overdue" && "overdue",
        item.pending_reminders === 0 && "noReminder",
        item.cost === null && "noCost",
      ].filter(Boolean) as Missing[],
    }))
    .filter((row) => row.missing.length)
    // The furthest from ready first.
    .sort((a, b) => b.missing.length - a.missing.length);
  const ready = active.length - lacking.length;
  // Rounded down, so that 100 means every item.
  return { score: active.length ? Math.floor((ready * 100) / active.length) : null, ready, total: active.length, lacking };
}

/** Coming days on which three or more active items fall due. */
export function sameDay(today: string, items: FigureItem[], dates: { item_id: string; date: string }[]) {
  const active = new Map(items.filter((item) => item.state === "active").map((item) => [item.id, item]));
  const days = new Map<string, Set<FigureItem>>();
  for (const { item_id, date } of dates) {
    const item = active.get(item_id);
    if (!item || date < today) continue;
    days.set(date, (days.get(date) ?? new Set()).add(item));
  }
  return [...days]
    .filter(([, found]) => found.size >= 3)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, found]) => ({ date, items: [...found].sort((a, b) => a.name.localeCompare(b.name)) }));
}
