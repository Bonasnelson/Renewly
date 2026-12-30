import { describe, expect, it } from "vitest";
import { compare, overlaps, planner, simulate } from "@/lib/savings/savings";

const paid = (id: string, cost: number, unit: "day" | "week" | "month" | "year", interval = 1, currency = "CAD") => ({
  id, cost, currency, recurrence_unit: unit, recurrence_interval: interval,
});

describe("simulate", () => {
  const items = [paid("video", 16.49, "month"), paid("phone", 45, "month"), paid("cover", 300, "year"), paid("vpn", 10, "month", 1, "USD")];

  it("changes nothing without a choice", () => {
    // 16.49 × 12 = 197.88, 45 × 12 = 540, plus 300.
    expect(simulate(items, {})).toEqual([
      { currency: "CAD", now: 1037.88, after: 1037.88 },
      { currency: "USD", now: 120, after: 120 },
    ]);
  });

  it("takes stopped items out and prices the others as typed, per currency", () => {
    // Stopped: 197.88. Phone at 420 a year instead of 540.
    const after = simulate(items, { video: { stop: true }, phone: { price: 420, unit: "year", interval: 1 } });
    expect(after[0]).toEqual({ currency: "CAD", now: 1037.88, after: 720 });
    expect(after[1]).toEqual({ currency: "USD", now: 120, after: 120 });
  });

  it("leaves out what has no cost or does not repeat", () => {
    expect(simulate([{ ...paid("a", 5, "month"), cost: null }, { ...paid("b", 5, "month"), recurrence_unit: null }], {})).toEqual([]);
  });

  it("counts other cycles by the same rule as analytics", () => {
    // Every 3 months: 4 a year. Weekly: 365 / 7 = 52.142857..., so 7 a week is 365 a year.
    expect(simulate([paid("q", 25, "month", 3), paid("w", 7, "week")], {})).toEqual([{ currency: "CAD", now: 465, after: 465 }]);
  });
});

describe("compare", () => {
  it("puts monthly against annual billing", () => {
    expect(compare({ price: 12.99, unit: "month", interval: 1 }, { price: 129, unit: "year", interval: 1 })).toEqual({ a: 155.88, b: 129, difference: 26.88 });
  });
});

describe("overlaps", () => {
  const item = (id: string, name: string, category = "subscriptions", provider: string | null = null) => ({ id, name, category, provider });
  const found = (...items: ReturnType<typeof item>[]) => overlaps(items).map((pair) => [pair.first.id, pair.second.id, pair.why]);

  it("pairs the same provider in the same category, whatever the case or accents", () => {
    expect(found(item("a", "Internet", "subscriptions", "Vidéotron"), item("b", "Television", "subscriptions", " videotron "))).toEqual([["a", "b", "provider"]]);
  });

  it("does not pair one provider across categories", () => {
    expect(found(item("a", "Car", "insurance", "Acme"), item("b", "Card", "memberships", "Acme"))).toEqual([]);
  });

  it("pairs names when one holds all the words of the other", () => {
    expect(found(item("a", "Netflix"), item("b", "NETFLIX premium", "other"))).toEqual([["a", "b", "name"]]);
    expect(found(item("a", "Gym pass"), item("b", "Gympass"))).toEqual([]);
    expect(found(item("a", "Car"), item("b", "Car wash"))).toEqual([]);
  });
});

describe("planner", () => {
  it("lists items with a cancel-by date, soonest first", () => {
    const rows = [{ id: "late", cancel_by: "2027-05-01" }, { id: "none", cancel_by: null }, { id: "soon", cancel_by: "2027-01-15" }];
    expect(planner(rows).map((row) => row.id)).toEqual(["soon", "late"]);
  });
});
