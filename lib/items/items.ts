// Rules of the item screens that need no database. The browser uses them too.
import { currencies, reminderDays, type ReminderSet } from "@/lib/settings/settings";

export const categories = [
  "subscriptions",
  "insurance",
  "warranties",
  "personal_documents",
  "vehicle_documents",
  "memberships",
  "other",
] as const;
export type Category = (typeof categories)[number];

export const dueTypes = ["billing", "renewal", "expiration"] as const;
export type DueType = (typeof dueTypes)[number];

export const units = ["day", "week", "month", "year"] as const;
export type Unit = (typeof units)[number];

export const intervalRange: Record<Unit, [number, number]> = {
  day: [7, 365],
  week: [1, 52],
  month: [1, 60],
  year: [1, 20],
};

export const suggestedType = (category: Category): DueType =>
  category === "subscriptions" ? "billing" : category === "warranties" || category === "personal_documents" ? "expiration" : "renewal";

export type ReminderSets = Record<ReminderSet, number[]>;

/** Days before. The short-rhythm test is the one of the item_list view. */
export function suggestedDays(
  category: Category,
  unit: Unit | null,
  interval: number | null,
  autoRenew: boolean,
  sets: ReminderSets,
): number[] {
  const every = interval ?? 0;
  const short = (unit === "day" && every < 60) || (unit === "week" && every < 9) || (unit === "month" && every === 1);
  if (short) return autoRenew && sets.short.length ? [Math.max(...sets.short)] : sets.short;
  return category === "personal_documents" ? sets.documents : sets.long;
}

export const todayIn = (timezone: string, now = new Date()) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);

export const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 86_400_000;

export function isDate(text: string) {
  const time = /^(19|2[01])\d\d-\d\d-\d\d$/.test(text) ? Date.parse(text) : NaN;
  return !Number.isNaN(time) && new Date(time).toISOString().startsWith(text);
}

export type Reminder = ({ days_before: number } | { date: string }) & { time?: string };

/** "b:30@09:00" or "d:2027-02-10", as the form's checkboxes hold them. */
function parseReminder(value: string): Reminder | null {
  const match = /^(?:b:([1-9]\d{0,3})|d:([\d-]{10}))(?:@([01]\d|2[0-3]):([0-5]\d))?$/.exec(value);
  if (!match) return null;
  const [, days, date, hour, minute] = match;
  const time = hour ? { time: `${hour}:${minute}` } : {};
  if (days) return Number(days) <= 3650 ? { days_before: Number(days), ...time } : null;
  return isDate(date) ? { date, ...time } : null;
}

/**
 * What add_item and edit_item take beside the item. The first five are always sent; the rest only when
 * the form asked, and empty then clears it.
 */
export type Terms = {
  notice_days: number | null;
  contract_end: string | null;
  free_trial: boolean;
  intro_ends: string | null;
  price_after: number | null;
  provider?: string;
  cancel_steps?: string;
  cancel_url?: string;
  risk?: "low" | "medium" | "high" | null;
  custom_category_id?: string | null;
  /** By field id. */
  fields?: Record<string, string>;
};

export type ItemInput = {
  p_name: string;
  p_category: Category;
  p_due_type: DueType;
  p_due_date: string;
  p_description: string;
  p_notes: string;
  p_cost: number | null;
  p_currency: string | null;
  p_recurrence_unit: Unit | null;
  p_recurrence_interval: number | null;
  p_auto_renew: boolean;
  p_reminders: Reminder[];
  p_terms: Terms;
};

/** A typed amount, "1 234,5" included. Null when empty, undefined when it is not an amount. */
export function parseCost(value: string): number | null | undefined {
  const amount = value.replace(/\s/g, "").replace(",", ".");
  if (!amount) return null;
  return /^\d{1,10}(\.\d{1,2})?$/.test(amount) ? Number(amount) : undefined;
}

export type Field = "name" | "category" | "due_type" | "due_date" | "description" | "notes" | "cost" | "every" | "reminders" | "notice_days" | "contract_end" | "intro_ends" | "price_after" | "provider" | "cancel_steps" | "cancel_url" | "risk" | "custom_category_id" | "fields";

const oneOf = <T extends string>(list: readonly T[], value: string): value is T => (list as readonly string[]).includes(value);

/** Checks the add and edit form. On a wrong field there is no item. */
export function parseItem(data: FormData): { item?: ItemInput; errors: Field[] } {
  const text = (key: string) => String(data.get(key) ?? "").replaceAll("\r\n", "\n");
  const errors: Field[] = [];
  const length = (value: string) => [...value].length;

  const name = text("name").trim();
  if (!name || length(name) > 120) errors.push("name");
  const category = text("category");
  if (!oneOf(categories, category)) errors.push("category");
  const dueType = text("due_type");
  if (!oneOf(dueTypes, dueType)) errors.push("due_type");
  const dueDate = text("due_date");
  if (!isDate(dueDate)) errors.push("due_date");
  const description = text("description").trim();
  if (length(description) > 300) errors.push("description");
  const notes = text("notes");
  if (length(notes) > 2000) errors.push("notes");

  // French writes 1 234,50.
  const cost = parseCost(text("cost"));
  if (cost === undefined) errors.push("cost");
  const currency = text("currency");

  const repeat = text("repeat");
  let unit: Unit | null = repeat === "month" || repeat === "year" ? repeat : null;
  let interval: number | null = unit ? 1 : null;
  if (repeat === "custom") {
    const chosen = text("unit");
    const every = Number(text("every"));
    if (oneOf(units, chosen) && Number.isInteger(every) && every >= intervalRange[chosen][0] && every <= intervalRange[chosen][1]) {
      unit = chosen;
      interval = every;
    } else errors.push("every");
  }

  const notice = text("notice_days").trim();
  if (notice && !(/^\d{1,3}$/.test(notice) && Number(notice) <= 365)) errors.push("notice_days");
  const contractEnd = text("contract_end");
  if (contractEnd && !isDate(contractEnd)) errors.push("contract_end");

  // The introductory price and its end date go together.
  const introEnds = text("intro_ends");
  const priceAfter = parseCost(text("price_after"));
  if (introEnds ? !isDate(introEnds) : priceAfter !== null) errors.push("intro_ends");
  if (priceAfter === undefined || (introEnds && priceAfter === null)) errors.push("price_after");

  const extra = text("extra_date");
  const reminders = [...data.getAll("reminder").map(String), ...(extra ? [`d:${extra}`] : [])].map(parseReminder);
  if (reminders.length > 10 || reminders.includes(null)) errors.push("reminders");

  const extra_terms: Partial<Terms> = {};
  const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
  for (const [key, max] of [["provider", 80], ["cancel_steps", 1000], ["cancel_url", 300]] as const) {
    if (!data.has(key)) continue;
    const value = text(key).trim();
    if (length(value) > max) errors.push(key);
    extra_terms[key] = value;
  }
  // Screens make a link of it, so no other scheme gets in.
  if (extra_terms.cancel_url && !/^https?:\/\/\S+$/.test(extra_terms.cancel_url)) errors.push("cancel_url");
  if (data.has("risk")) {
    const risk = text("risk");
    if (risk && !["low", "medium", "high"].includes(risk)) errors.push("risk");
    extra_terms.risk = (risk || null) as Terms["risk"];
  }
  if (data.has("custom_category_id")) {
    const own = text("custom_category_id");
    if (own && !uuid.test(own)) errors.push("custom_category_id");
    extra_terms.custom_category_id = own || null;
  }
  const fields = [...data.keys()].filter((key) => key.startsWith("field_")).map((key) => [key.slice(6), text(key).trim()]);
  if (fields.length) {
    // The form says which fields hold numbers: a French comma is taken, the rest is as the database checks it.
    let wrongNumber = false;
    for (const entry of fields) {
      if (!entry[1] || !data.getAll("number_field").includes(entry[0])) continue;
      entry[1] = entry[1].replace(",", ".");
      wrongNumber ||= !/^-?\d{1,12}(\.\d{1,4})?$/.test(entry[1]);
    }
    if (wrongNumber || fields.length > 10 || fields.some(([id, value]) => !uuid.test(id) || length(value) > 200)) errors.push("fields");
    extra_terms.fields = Object.fromEntries(fields);
  }

  if (errors.length) return { errors };
  return {
    errors,
    item: {
      p_name: name,
      p_category: category as Category,
      p_due_type: dueType as DueType,
      p_due_date: dueDate,
      p_description: description,
      p_notes: notes,
      p_cost: cost ?? null,
      p_currency: oneOf(currencies, currency) ? currency : null,
      p_recurrence_unit: unit,
      p_recurrence_interval: interval,
      p_auto_renew: unit !== null && data.get("auto_renew") !== null,
      p_reminders: reminders as Reminder[],
      p_terms: {
        notice_days: notice ? Number(notice) : null, contract_end: contractEnd || null,
        free_trial: data.has("free_trial"),
        intro_ends: introEnds || null,
        price_after: priceAfter ?? null,
        ...extra_terms,
      },
    },
  };
}

/** A named set of reminders, copied onto an item when chosen. An empty time is the user's usual one. */
export type NamedSet = { id: string; name: string; days: number[]; time: string | null };

/** The reminder set form in Settings, or what is wrong with it. */
export function parseNamedSet(data: FormData): Omit<NamedSet, "id"> | "name" | "days" | "failed" {
  const name = String(data.get("name") ?? "").trim();
  if (!name || [...name].length > 40) return "name";
  const days = reminderDays(String(data.get("days") ?? ""));
  if (!days?.length) return "days";
  const time = String(data.get("time") ?? "");
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return "failed";
  return { name, days, time: time || null };
}

export const statuses = ["overdue", "due_soon", "upcoming", "paused", "ended", "archived"] as const;
export const sorts = ["date", "name", "cost"] as const;
export const pageSize = 50;

export type Filters = {
  q: string;
  category: Category | "";
  type: DueType | "";
  status: (typeof statuses)[number] | "";
  sort: (typeof sorts)[number];
  page: number;
};

export function parseFilters(params: Record<string, string | string[] | undefined>): Filters {
  const text = (key: string) => {
    const value = params[key];
    return typeof value === "string" ? value.trim().slice(0, 120) : "";
  };
  const known = <T extends string>(list: readonly T[], key: string) => {
    const value = text(key);
    return oneOf(list, value) ? value : "";
  };
  const page = Number(text("page"));
  return {
    q: text("q"),
    category: known(categories, "category"),
    type: known(dueTypes, "type"),
    status: known(statuses, "status"),
    sort: known(sorts, "sort") || "date",
    page: Number.isInteger(page) && page > 1 ? Math.min(page, 1000) : 1,
  };
}

/** The filters as the address holds them, without the ones at their default. */
export function filterQuery(filters: Filters) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === "sort" && value === "date") && !(key === "page" && value === 1)) query.set(key, String(value));
  }
  const text = query.toString().replaceAll("+", "%20");
  return text ? `?${text}` : "";
}
