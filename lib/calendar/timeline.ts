// The timeline: what is overdue, then the dates of the next twelve months. Reminders stay on the calendar.
import { addDays, type PlanEntry } from "./entries";

export function timeline(entries: PlanEntry[], today: string) {
  const end = addDays(today, 365);
  const overdue: PlanEntry[] = [];
  const months: { month: string; entries: PlanEntry[] }[] = [];
  // The entries arrive ordered by date.
  for (const entry of entries) {
    if (entry.kind === "reminder") continue;
    if (entry.on_date < today) {
      if (entry.kind === "due" && !entry.kept) overdue.push(entry);
    } else if (entry.on_date < end) {
      const month = entry.on_date.slice(0, 7);
      if (months.at(-1)?.month !== month) months.push({ month, entries: [] });
      months.at(-1)!.entries.push(entry);
    }
  }
  return { overdue, months };
}
