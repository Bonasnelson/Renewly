// The savings screen's sums and lists. Nothing here writes: a simulation is only arithmetic.
import type { Unit } from "@/lib/items/items";
import { perYear } from "@/lib/reports/reports";

export type Price = { price: number; unit: Unit; interval: number };
export type Priced = { id: string; cost: number | null; currency: string; recurrence_unit: Unit | null; recurrence_interval: number | null };
export type Change = { stop: true } | Price;

const yearlyCents = ({ price, unit, interval }: Price) => Math.round((price * 100 * perYear[unit]) / interval);

/** What a year costs now and with the choices made, per currency. Items without a cost or a cycle are left out. */
export function simulate(items: Priced[], changes: Record<string, Change>) {
  const sums = new Map<string, { now: number; after: number }>();
  for (const item of items) {
    if (item.cost === null || !item.recurrence_unit) continue;
    const now = yearlyCents({ price: item.cost, unit: item.recurrence_unit, interval: item.recurrence_interval ?? 1 });
    const change = changes[item.id];
    const sum = sums.get(item.currency) ?? { now: 0, after: 0 };
    sum.now += now;
    sum.after += !change ? now : "stop" in change ? 0 : yearlyCents(change);
    sums.set(item.currency, sum);
  }
  return [...sums].sort(([a], [b]) => a.localeCompare(b)).map(([currency, sum]) => ({ currency, now: sum.now / 100, after: sum.after / 100 }));
}

/** Two plans side by side, by what each costs in a year. A positive difference means the second is cheaper. */
export function compare(a: Price, b: Price) {
  const [first, second] = [yearlyCents(a), yearlyCents(b)];
  return { a: first / 100, b: second / 100, difference: (first - second) / 100 };
}

const words = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Every word of the shorter name is in the longer one. Very short names match too much to count. */
function similar(a: string[], b: string[]) {
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  return short.join("").length >= 4 && short.every((word) => long.includes(word));
}

/** Pairs that may pay for the same thing: one provider in one category, or names that look alike. */
// shortcut: every pair is compared; fine for the few hundred items one account may hold.
export function overlaps<T extends { name: string; category: string; provider: string | null }>(items: T[]) {
  const read = items.map((item) => ({ item, name: words(item.name), provider: words(item.provider ?? "").join(" ") }));
  return read.flatMap((first, at) =>
    read.slice(at + 1).flatMap((second) => {
      const sameProvider = first.provider !== "" && first.provider === second.provider && first.item.category === second.item.category;
      if (!sameProvider && !similar(first.name, second.name)) return [];
      return [{ first: first.item, second: second.item, why: sameProvider ? ("provider" as const) : ("name" as const) }];
    }),
  );
}

/** Items that have a last day to cancel, soonest first. */
export function planner<T extends { cancel_by: string | null }>(items: T[]) {
  return items.filter((item): item is T & { cancel_by: string } => item.cancel_by !== null).sort((a, b) => a.cancel_by.localeCompare(b.cancel_by));
}
