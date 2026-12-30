import { describe, expect, it } from "vitest";
import { parseReport, reportRows, reportYears, totals, type ReportData } from "@/lib/reports/reports";

const item = (id: string, more: Partial<ReportData["items"][number]> = {}) => ({
  id, name: `Item ${id}`, category: "subscriptions", cost: 10, currency: "CAD",
  recurrence_unit: "month", recurrence_interval: 1, paused_at: null, ended_at: null, archived_at: null, ...more,
});
const date = (id: string, item_id: string, due_date: string, outcome: string | null = null, more = {}) => ({
  id, item_id, due_date, outcome, resolved_on: outcome && due_date, cost: null, currency: null, ...more,
});

const data: ReportData = {
  items: [
    item("a"),
    item("gone", { cost: 30, recurrence_interval: 3, ended_at: "2026-05-02T10:00:00Z" }),
    item("back"),
    item("w", { category: "warranties", cost: null, recurrence_unit: null, recurrence_interval: null }),
    item("held", { paused_at: "2026-01-02T00:00:00Z" }),
    item("usd", { currency: "USD", cost: 5.5 }),
  ],
  occurrences: [
    date("a1", "a", "2025-12-15", "renewed", { cost: 9, currency: "CAD" }),
    date("a2", "a", "2026-01-15", "renewed", { cost: 10, currency: "CAD" }),
    date("a3", "a", "2026-02-15", "renewed", { cost: 10.1, currency: "CAD" }),
    date("a4", "a", "2026-07-15"),
    date("g1", "gone", "2026-05-02", "cancelled"),
    date("b1", "back", "2026-03-01", "cancelled"),
    date("w1", "w", "2026-04-01"),
    date("h1", "held", "2026-08-01"),
    date("u1", "usd", "2026-09-01"),
  ],
  reminders: [
    { id: "r1", occurrence_id: "w1", remind_on: "2026-03-01", send_at: "2026-03-01T14:00:00Z", status: "skipped" },
    { id: "r2", occurrence_id: "a4", remind_on: "2026-06-01", send_at: "2026-06-01T13:00:00Z", status: "pending" },
    { id: "r3", occurrence_id: "a2", remind_on: "2026-01-08", send_at: "2026-01-08T14:00:00Z", status: "sent" },
    { id: "r4", occurrence_id: "u1", remind_on: "2026-08-25", send_at: "2026-08-25T13:00:00Z", status: "pending" },
  ],
  price_changes: [
    { id: 1, item_id: "a", cost: 9, currency: "CAD", changed_on: "2025-01-01" },
    { id: 2, item_id: "a", cost: 10, currency: "CAD", changed_on: "2026-01-02" },
    { id: 3, item_id: "usd", cost: 5.5, currency: "USD", changed_on: "2026-01-02" },
  ],
  payments: [
    { occurrence_id: "a3", amount: 12.2, currency: "CAD", paid_on: "2026-02-14" },
    { occurrence_id: "a4", amount: 3, currency: "CAD", paid_on: "2027-01-01" },
  ],
};

const now = new Date("2026-06-10T12:00:00Z");
const rows = (kind: Parameters<typeof reportRows>[1], year = 2026) => reportRows(data, kind, year, "2026-06-10", now);
const picked = (kind: Parameters<typeof reportRows>[1], year = 2026) => rows(kind, year).map((row) => [row.key, row.date, row.amount, row.note]);

describe("reportRows", () => {
  it("annual lists every date of the year with what became of it", () => {
    expect(picked("annual")).toEqual([
      ["a2", "2026-01-15", 10, "renewed"],
      ["a3", "2026-02-15", 10.1, "renewed"],
      ["b1", "2026-03-01", 10, "cancelled"],
      ["w1", "2026-04-01", null, "open"],
      ["g1", "2026-05-02", 30, "cancelled"],
      ["a4", "2026-07-15", 10, "open"],
      ["h1", "2026-08-01", 10, "open"],
      ["u1", "2026-09-01", 5.5, "open"],
    ]);
  });

  it("spending takes the recorded payment by its day, and else the expected amount of a renewed date", () => {
    expect(picked("spending")).toEqual([
      ["a2", "2026-01-15", 10, "expected"],
      ["a3", "2026-02-14", 12.2, "recorded"],
    ]);
    expect(picked("spending", 2027)).toEqual([["a4", "2027-01-01", 3, "recorded"]]);
  });

  it("obligations are the open dates of items that run", () => {
    expect(rows("obligations").map((row) => [row.key, row.note])).toEqual([["w1", "overdue"], ["a4", "open"], ["u1", "open"]]);
  });

  it("expired is a past date nobody renewed or cancelled", () => {
    expect(rows("expired").map((row) => row.key)).toEqual(["w1"]);
  });

  it("price changes leave out the first price", () => {
    expect(rows("price_change").map((row) => [row.name, row.date, row.from, row.amount])).toEqual([["Item a", "2026-01-02", 9, 10]]);
  });

  it("warranties of the year", () => {
    expect(rows("warranty").map((row) => [row.key, row.note])).toEqual([["w1", "overdue"]]);
  });

  it("missed reminders were skipped, or wait a day past their time", () => {
    expect(rows("missed").map((row) => [row.key, row.date])).toEqual([["r1", "2026-03-01"], ["r2", "2026-06-01"]]);
  });

  it("savings count a year of what stays cancelled", () => {
    // 30 every 3 months; the reactivated item is not a saving.
    expect(picked("savings")).toEqual([["g1", "2026-05-02", 120, null]]);
  });
});

describe("totals", () => {
  it("adds cents exactly and keeps currencies apart", () => {
    expect(totals(rows("annual"))).toEqual([{ currency: "CAD", amount: 80.1 }, { currency: "USD", amount: 5.5 }]);
  });
});

describe("parseReport", () => {
  it("falls back to this year's annual report", () => {
    expect(parseReport({}, "2026-06-10")).toEqual({ kind: "annual", year: 2026, compare: null });
    expect(parseReport({ report: "x", year: "1e3", compare: ["2025"] }, "2026-06-10")).toEqual({ kind: "annual", year: 2026, compare: null });
    expect(parseReport({ report: "savings", year: "2025", compare: "2024" }, "2026-06-10")).toEqual({ kind: "savings", year: 2025, compare: 2024 });
    expect(parseReport({ compare: "2026" }, "2026-06-10").compare).toBeNull();
  });

  it("offers the years that hold something, and this one", () => {
    expect(reportYears(data, "2026-06-10")).toEqual([2027, 2026, 2025]);
  });
});

it("an open date after the introductory price ends is listed at the price after it", () => {
  const intro: ReportData = {
    items: [item("i", { cost: 10, intro_ends: "2026-07-31", price_after: 20 })],
    occurrences: [
      date("i1", "i", "2026-06-15", "renewed", { cost: 10, currency: "CAD" }),
      date("i2", "i", "2026-08-15"),
    ],
    reminders: [],
    price_changes: [],
    payments: [],
  };
  expect(reportRows(intro, "annual", 2026, "2026-06-20").map((row) => row.amount)).toEqual([10, 20]);
  expect(reportRows(intro, "obligations", 2026, "2026-06-20").map((row) => row.amount)).toEqual([20]);
  // The last day of the introductory price is still at it.
  const onTheDay: ReportData = { ...intro, occurrences: [date("i3", "i", "2026-07-31")] };
  expect(reportRows(onTheDay, "annual", 2026, "2026-06-20").map((row) => row.amount)).toEqual([10]);
});
