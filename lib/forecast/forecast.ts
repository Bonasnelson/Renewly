// Amounts due ahead, worked out from what figures() returns. One currency at a time.

export type ForecastItem = { id: string; currency: string; cost: number | null; status: string | null };
/** A date may carry its own amount: one kept before it passed is charged at what it cost then. */
export type ForecastDate = { item_id: string; date: string; cost?: number | null; currency?: string };

/** Same day of a later month, or its last day when the month is shorter. */
export function addMonths(day: string, months: number) {
  const [year, month, date] = day.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + months + 1, 0));
  last.setUTCDate(Math.min(date, last.getUTCDate()));
  return last.toISOString().slice(0, 10);
}

export function forecast(
  { today, items, dates }: { today: string; items: ForecastItem[]; dates: ForecastDate[] },
  currency: string,
) {
  const inDays = (days: number) => new Date(Date.parse(today) + days * 86_400_000).toISOString().slice(0, 10);
  const ends = { days30: inDays(30), days90: inDays(90), months6: addMonths(today, 6), months12: addMonths(today, 12) };
  // Summed in cents: amounts have two decimals.
  const totals = { days30: 0, days90: 0, months6: 0, months12: 0 };
  // This month and the twelve after it, empty ones included.
  const months = new Map(Array.from({ length: 13 }, (_, i) => [addMonths(`${today.slice(0, 7)}-01`, i).slice(0, 7), 0]));
  const unknown = new Set<string>();
  const counted = new Map(items.filter((i) => i.status !== "overdue").map((i) => [i.id, i]));

  for (const { item_id, date, ...own } of dates) {
    const item = counted.get(item_id);
    if (!item || date < today || date > ends.months12 || (own.currency ?? item.currency) !== currency) continue;
    const cost = own.cost === undefined ? item.cost : own.cost;
    if (cost === null) {
      unknown.add(item_id);
      continue;
    }
    const cents = Math.round(cost * 100);
    for (const key of Object.keys(totals) as (keyof typeof totals)[]) if (date <= ends[key]) totals[key] += cents;
    const month = date.slice(0, 7);
    months.set(month, (months.get(month) ?? 0) + cents);
  }

  return {
    days30: totals.days30 / 100,
    days90: totals.days90 / 100,
    months6: totals.months6 / 100,
    months12: totals.months12 / 100,
    months: [...months].map(([month, cents]) => ({ month, total: cents / 100 })),
    unknown: unknown.size,
  };
}
