// Ready lists for a life event. Nothing is added until the user ticks a row and gives its date.
import { parseItem, suggestedDays, type Category, type DueType, type ItemInput, type ReminderSets } from "./items";
import { isId } from "./store";

type Row = { key: string; category: Category; type: DueType; repeat?: "month" | "year" };

/** A repeat is set only where the rhythm is the usual one; the user can change it on the item. */
export const templates = {
  move: [
    { key: "homeInsurance", category: "insurance", type: "renewal", repeat: "year" },
    { key: "lease", category: "other", type: "renewal" },
    { key: "internet", category: "subscriptions", type: "billing", repeat: "month" },
    { key: "mailForwarding", category: "other", type: "expiration" },
    { key: "parkingPermit", category: "vehicle_documents", type: "expiration" },
  ],
  car: [
    { key: "carInsurance", category: "insurance", type: "renewal", repeat: "year" },
    { key: "registration", category: "vehicle_documents", type: "renewal", repeat: "year" },
    { key: "driversLicence", category: "personal_documents", type: "expiration" },
    { key: "carWarranty", category: "warranties", type: "expiration" },
    { key: "roadside", category: "memberships", type: "renewal", repeat: "year" },
  ],
} as const satisfies Record<string, readonly Row[]>;

export type LifeEvent = keyof typeof templates;
export type TemplateKey = (typeof templates)[LifeEvent][number]["key"];

/** The ticked rows, as import_items takes them. Every ticked row needs a date that has not passed. */
export function templateItems(
  event: string,
  data: FormData,
  { name, sets, today }: { name: (key: TemplateKey) => string; sets: ReminderSets; today: string },
): { items: (ItemInput & { p_id: string })[] } | { error: "none" | "failed" } | { error: "date"; keys: TemplateKey[] } {
  // The event, the ticks and the ids come from the browser.
  if (!Object.hasOwn(templates, event)) return { error: "failed" };
  const picked = new Set(data.getAll("pick"));
  const rows = templates[event as LifeEvent].filter((row) => picked.has(row.key));
  if (!rows.length) return { error: "none" };

  const items: (ItemInput & { p_id: string })[] = [];
  const wrongDates: TemplateKey[] = [];
  for (const row of rows) {
    const id = data.get(`id_${row.key}`);
    if (!isId(id)) return { error: "failed" };
    const form = new FormData();
    form.set("name", name(row.key));
    form.set("category", row.category);
    form.set("due_type", row.type);
    form.set("due_date", String(data.get(`date_${row.key}`) ?? ""));
    if ("repeat" in row) form.set("repeat", row.repeat);
    const { item } = parseItem(form);
    if (!item || item.p_due_date < today) {
      wrongDates.push(row.key);
      continue;
    }
    item.p_reminders = suggestedDays(item.p_category, item.p_recurrence_unit, item.p_recurrence_interval, false, sets)
      .map((days) => ({ days_before: days }));
    items.push({ p_id: id, ...item });
  }
  return wrongDates.length ? { error: "date", keys: wrongDates } : { items };
}
