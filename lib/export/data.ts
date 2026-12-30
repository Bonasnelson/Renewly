// The CSV files of the data export, built from what export_data() returns.
import { itemColumns } from "@/lib/import/items";
import { csv } from "./csv";

type ExportItem = {
  id: string;
  name: string;
  category: string;
  due_type: string;
  description: string;
  notes: string;
  cost: number | null;
  currency: string;
  recurrence_unit: string | null;
  recurrence_interval: number | null;
  auto_renew: boolean;
  notice_days: number | null;
  contract_end: string | null;
  free_trial: boolean;
  ended_at: string | null;
  archived_at: string | null;
};

type ExportOccurrence = {
  item_id: string;
  due_date: string;
  outcome: string | null;
  resolved_on: string | null;
  cost: number | null;
  currency: string | null;
};

export type ExportData = { items: ExportItem[]; occurrences: ExportOccurrence[] };

// The columns the import reads come first, under the same names, so the file imports again.
export function itemsCsv({ items, occurrences }: ExportData): string {
  // Occurrences arrive in date order, so the open one, or the last one of an ended item, wins.
  const dates = new Map<string, string>();
  const open = new Set<string>();
  for (const { item_id, due_date, outcome } of occurrences) {
    if (open.has(item_id)) continue;
    dates.set(item_id, due_date);
    if (outcome === null) open.add(item_id);
  }

  return csv(
    [...itemColumns, "ended_at", "archived_at", "item_id"],
    items.map((item) => {
      const values: Record<(typeof itemColumns)[number], string | number | null | undefined> = {
        ...item,
        due_date: dates.get(item.id),
        repeat_unit: item.recurrence_unit,
        repeat_every: item.recurrence_interval,
        auto_renew: item.auto_renew ? "yes" : "no",
        free_trial: item.free_trial ? "yes" : "no",
      };
      return [...itemColumns.map((column) => values[column]), item.ended_at, item.archived_at, item.id];
    }),
  );
}

export function occurrencesCsv({ items, occurrences }: ExportData): string {
  const names = new Map(items.map((item) => [item.id, item.name]));
  return csv(
    ["item_id", "name", "due_date", "outcome", "resolved_on", "cost", "currency"],
    occurrences.map((o) => [o.item_id, names.get(o.item_id), o.due_date, o.outcome, o.resolved_on, o.cost, o.currency]),
  );
}
