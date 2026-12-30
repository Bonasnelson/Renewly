// The reports, worked out from what export_data() returns, so a report and its list cannot differ.

export const reportKinds = ["annual", "spending", "obligations", "expired", "price_change", "warranty", "missed", "savings"] as const;
export type ReportKind = (typeof reportKinds)[number];

/** The parts of export_data() a report reads. */
export type ReportData = {
  items: {
    id: string;
    name: string;
    category: string;
    cost: number | null;
    currency: string;
    recurrence_unit: string | null;
    recurrence_interval: number | null;
    paused_at: string | null;
    ended_at: string | null;
    archived_at: string | null;
    intro_ends?: string | null;
    price_after?: number | null;
  }[];
  occurrences: {
    id: string;
    item_id: string;
    due_date: string;
    outcome: string | null;
    resolved_on: string | null;
    cost: number | null;
    currency: string | null;
  }[];
  reminders: { id: string; occurrence_id: string; remind_on: string; send_at: string; status: string }[];
  price_changes: { id: number; item_id: string; cost: number | null; currency: string; changed_on: string }[];
  payments: { occurrence_id: string; amount: number; currency: string; paid_on: string }[];
};

export type ReportNote = "renewed" | "cancelled" | "no_action" | "open" | "overdue" | "recorded" | "expected";

export type ReportRow = {
  key: string;
  itemId: string;
  name: string;
  date: string;
  amount: number | null;
  currency: string;
  note: ReportNote | null;
  /** The price before, in a price change. */
  from?: number;
};

export const perYear: Record<string, number> = { day: 365, week: 365 / 7, month: 12, year: 1 };
const cents = (amount: number) => Math.round(amount * 100) / 100;

export function reportRows(data: ReportData, kind: ReportKind, year: number, today: string, now = new Date()): ReportRow[] {
  const items = new Map(data.items.map((item) => [item.id, item]));
  const dates = new Map(data.occurrences.map((date) => [date.id, date]));
  const inYear = (day: string) => day.startsWith(`${year}-`);
  const rows: ReportRow[] = [];

  /** A row about one due date. A resolved date keeps the amount it had. */
  const add = (key: string, occurrence: ReportData["occurrences"][number], day: string, note: ReportNote | null, amount?: number, currency?: string) => {
    const item = items.get(occurrence.item_id);
    if (!item || !inYear(day)) return;
    rows.push({
      key,
      itemId: item.id,
      name: item.name,
      date: day,
      // An open date after the introductory price ends is due at the price after it.
      amount: amount ?? occurrence.cost ?? (!occurrence.outcome && item.intro_ends && occurrence.due_date > item.intro_ends ? (item.price_after ?? null) : item.cost),
      currency: currency ?? occurrence.currency ?? item.currency,
      note,
    });
  };
  const open = (day: string): ReportNote => (day < today ? "overdue" : "open");

  if (kind === "price_change") {
    const last = new Map<string, ReportData["price_changes"][number]>();
    for (const change of [...data.price_changes].sort((a, b) => a.id - b.id)) {
      const before = last.get(change.item_id);
      last.set(change.item_id, change);
      const item = items.get(change.item_id);
      if (!item || !inYear(change.changed_on) || before?.currency !== change.currency) continue;
      if (before.cost === null || change.cost === null || before.cost === change.cost) continue;
      rows.push({ key: String(change.id), itemId: item.id, name: item.name, date: change.changed_on, amount: change.cost, currency: change.currency, note: null, from: before.cost });
    }
  } else if (kind === "missed") {
    const dayAgo = now.getTime() - 86_400_000;
    for (const reminder of data.reminders) {
      const occurrence = dates.get(reminder.occurrence_id);
      const late = reminder.status === "pending" && Date.parse(reminder.send_at) < dayAgo;
      if (occurrence && (reminder.status === "skipped" || late)) add(reminder.id, occurrence, reminder.remind_on, null);
    }
  } else {
    const paid = new Map(data.payments.map((payment) => [payment.occurrence_id, payment]));
    for (const occurrence of data.occurrences) {
      const item = items.get(occurrence.item_id);
      if (!item) continue;
      const { id, due_date: due, outcome } = occurrence;
      if (kind === "annual") add(id, occurrence, due, (outcome as ReportNote | null) ?? "open");
      if (kind === "spending") {
        const payment = paid.get(id);
        if (payment) add(id, occurrence, payment.paid_on, "recorded", payment.amount, payment.currency);
        else if (outcome === "renewed" && (occurrence.cost ?? item.cost) !== null) add(id, occurrence, due, "expected");
      }
      if (kind === "obligations" && !outcome && !item.paused_at && !item.ended_at && !item.archived_at) add(id, occurrence, due, open(due));
      if (kind === "expired" && due < today && (!outcome || outcome === "no_action")) add(id, occurrence, due, outcome ? "no_action" : "overdue");
      if (kind === "warranty" && item.category === "warranties") add(id, occurrence, due, (outcome as ReportNote | null) ?? open(due));
      // Taken up again, it saves nothing.
      if (kind === "savings" && outcome === "cancelled" && item.ended_at) {
        const cost = occurrence.cost ?? item.cost;
        const times = item.recurrence_unit ? perYear[item.recurrence_unit] / (item.recurrence_interval ?? 1) : 1;
        add(id, occurrence, occurrence.resolved_on ?? due, null, cost === null ? undefined : cents(cost * times));
      }
    }
  }
  return rows.sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
}

/** One sum for each currency; amounts in different currencies are never added. */
export function totals(rows: ReportRow[]) {
  const sums = new Map<string, number>();
  for (const row of rows) {
    if (row.amount !== null) sums.set(row.currency, (sums.get(row.currency) ?? 0) + Math.round(row.amount * 100));
  }
  return [...sums].sort(([a], [b]) => a.localeCompare(b)).map(([currency, sum]) => ({ currency, amount: sum / 100 }));
}

export function reportYears(data: ReportData, today: string) {
  const days = [
    today,
    ...data.occurrences.map((date) => date.due_date),
    ...data.payments.map((payment) => payment.paid_on),
  ];
  return [...new Set(days.map((day) => Number(day.slice(0, 4))))].sort((a, b) => b - a);
}

/** The choices held in the address. */
export function parseReport(params: Record<string, string | string[] | undefined>, today: string) {
  const year = (value: string | string[] | undefined) => (typeof value === "string" && /^(19|2[01])\d\d$/.test(value) ? Number(value) : null);
  const kind = reportKinds.find((one) => one === params.report) ?? "annual";
  const shown = year(params.year) ?? Number(today.slice(0, 4));
  const compare = year(params.compare);
  return { kind, year: shown, compare: compare === shown ? null : compare };
}
