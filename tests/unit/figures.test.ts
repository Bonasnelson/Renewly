import { describe, expect, it } from "vitest";
import { forecast } from "@/lib/forecast/forecast";
import {
  ahead, decisions, dueBy, groups, handledRows, lastReminders, lookBack, narrow, pickCurrency, recurring, share, sharesBy, timing, type FigureItem, type Figures, type Handled,
} from "@/lib/dashboard/figures";

const item = (id: string, more: Partial<FigureItem> = {}): FigureItem => ({
  id, name: id, category: "other", due_type: "renewal", currency: "CAD", cost: 10, yearly_cost: null,
  repeats: false, auto_renew: false, state: "active", status: "upcoming", due_date: "2027-03-01",
  days_left: 61, pending_reminders: 1, cancelled: false, ...more,
});

const handled = (more: Partial<Handled> = {}): Handled => ({
  item_id: "a", name: "a", category: "other", due_type: "renewal", currency: "CAD", due_date: "2026-12-01",
  outcome: "renewed", counted: true, on_time: true, days_early: 3, reminder_days_before: 7, ...more,
});

const ids = (items: FigureItem[]) => items.map((each) => each.id);

describe("groups", () => {
  const all = [
    item("late", { status: "overdue", days_left: -2 }),
    item("today", { status: "due_soon", days_left: 0 }),
    item("week", { status: "due_soon", days_left: 7 }),
    item("eight", { days_left: 8, pending_reminders: 0 }),
    item("sixty-one", { days_left: 61, auto_renew: true, repeats: true, cost: null }),
    item("far", { days_left: 91 }),
    item("ended", { state: "ended", status: null, days_left: null }),
    item("archived", { state: "archived", status: null, days_left: 3 }),
  ];
  const found = groups(all);

  it("counts only active items, and keeps overdue apart from what is coming", () => {
    expect(ids(found.active)).toEqual(["late", "today", "week", "eight", "sixty-one", "far"]);
    expect(ids(found.decide)).toEqual(["late", "today", "week"]);
    expect(ids(found.overdue)).toEqual(["late"]);
    expect(ids(found.due7)).toEqual(["today", "week"]);
    expect(ids(found.due30)).toEqual(["today", "week", "eight"]);
    expect(ids(found.due90)).toEqual(["today", "week", "eight", "sixty-one"]);
  });

  it("puts each coming date in one band", () => {
    expect([found.to7, found.to30, found.to60, found.to90, found.later].map(ids)).toEqual(
      [["today", "week"], ["eight"], [], ["sixty-one"], ["far"]]);
  });

  it("lists what is worth fixing", () => {
    expect(ids(found.noReminder)).toEqual(["eight"]);
    expect(ids(found.noCost)).toEqual(["sixty-one"]);
    expect(ids(found.auto)).toEqual(["sixty-one"]);
  });
});

it("narrows items and their dates together", () => {
  const data: Figures = {
    today: "2026-12-30",
    items: [item("car", { category: "insurance" }), item("tv")],
    dates: [
      { item_id: "car", date: "2027-01-05", expected: false, kept: false, cost: 10, currency: "CAD" },
      { item_id: "tv", date: "2027-01-06", expected: false, kept: false, cost: 10, currency: "CAD" },
    ],
  };
  const only = narrow(data, { category: "insurance", type: "" });
  expect(ids(only.items)).toEqual(["car"]);
  expect(only.dates.map((each) => each.item_id)).toEqual(["car"]);
});

it("adds up what repeats, one currency at a time, and counts the unknown costs", () => {
  const money = recurring([
    item("a", { repeats: true, yearly_cost: 120.1, category: "insurance" }),
    item("b", { repeats: true, yearly_cost: 0.2 }),
    item("usd", { repeats: true, yearly_cost: 999, currency: "USD" }),
    item("unknown", { repeats: true, cost: null }),
    item("once", { repeats: false }),
    item("gone", { repeats: true, yearly_cost: 50, state: "ended" }),
  ], "CAD");
  expect(money.yearly).toBe(120.3);
  expect(money.monthly).toBe(10.03);
  expect(money.byCategory).toEqual([{ category: "insurance", total: 120.1 }, { category: "other", total: 0.2 }]);
  expect(money.largest.map((each) => each.id)).toEqual(["a", "b"]);
  expect(money.unknown).toBe(1);
});

it("charges a kept date at its own cost", () => {
  const items = [item("music", { cost: 15 })];
  const dates = [{ item_id: "music", date: "2027-01-05", cost: 10, currency: "CAD" }];
  expect(forecast({ today: "2026-12-30", items, dates }, "CAD").days30).toBe(10);
});

describe("share handled on time", () => {
  it("counts only what counts, and says how many are apart", () => {
    expect(share([handled(), handled({ on_time: false }), handled(), handled({ counted: false, on_time: false })]))
      .toEqual({ counted: 3, onTime: 2, percent: 67, apart: 1 });
  });

  it("has no percentage before anything came due", () => {
    expect(share([]).percent).toBeNull();
  });

  it("splits by month of the due date, oldest first", () => {
    const rows = [handled({ due_date: "2026-12-02" }), handled({ due_date: "2026-11-30", on_time: false })];
    expect(sharesBy(rows, (row) => row.due_date.slice(0, 7)).map((each) => [each.key, each.percent])).toEqual(
      [["2026-11", 0], ["2026-12", 100]]);
  });

  it("looks back 30 or 90 days, or this month and the 11 before it", () => {
    expect(lookBack("2026-12-30", "30")).toBe("2026-11-30");
    expect(lookBack("2026-12-30", "90")).toBe("2026-10-01");
    expect(lookBack("2026-12-30", "12m")).toBe("2026-01-01");
  });
});

it("lays the 12 months after this one out, empty ones included", () => {
  const months = ahead("2026-12-30", [
    { item_id: "a", date: "2026-12-31" },
    { item_id: "b", date: "2027-01-09" },
    { item_id: "a", date: "2027-01-02" },
    { item_id: "a", date: "2028-01-01" },
  ]);
  expect(months.map((each) => each.month).slice(0, 2)).toEqual(["2027-01", "2027-02"]);
  expect(months.length).toBe(12);
  expect(months[0].dates.map((each) => each.date)).toEqual(["2027-01-02", "2027-01-09"]);
  expect(months[11]).toEqual({ month: "2027-12", dates: [] });
});

it("says how early, what was decided and after which reminder, leaving out what nobody decided", () => {
  const rows = [
    handled({ days_early: 30, reminder_days_before: 30 }),
    handled({ days_early: 7, reminder_days_before: 7 }),
    handled({ days_early: 0, reminder_days_before: null, outcome: "cancelled" }),
    handled({ days_early: -2, on_time: false, reminder_days_before: null }),
    handled({ days_early: null, on_time: false, outcome: null, reminder_days_before: null }),
    handled({ counted: false, days_early: 0 }),
  ];
  expect(timing(rows)).toEqual({ early: 1, week: 1, day: 1, late: 1, open: 1 });
  expect(decisions(rows)).toEqual({ renewed: 3, cancelled: 1, no_action: 0, open: 1 });
  expect(lastReminders(rows)).toEqual([{ days: 30, count: 1 }, { days: 7, count: 1 }, { days: null, count: 1 }]);
});

it("finds the rows behind a bar", () => {
  const rows = [
    handled({ item_id: "a", days_early: -1, on_time: false }),
    handled({ item_id: "b", due_date: "2026-11-03", reminder_days_before: null }),
    handled({ item_id: "c", counted: false, days_early: -1 }),
  ];
  const found = (pick: string) => handledRows(rows, pick).map((row) => row.item_id);
  expect(found("timing:late")).toEqual(["a"]);
  expect(found("month:2026-11")).toEqual(["b"]);
  expect(found("reminder:none")).toEqual(["b"]);
  expect(found("reminder:7")).toEqual([]);
  expect(found("nonsense")).toEqual([]);
});

it("picks a currency the user has, and the items an amount due is made of", () => {
  const items = [item("a", { currency: "USD" }), item("b"), item("late", { status: "overdue" })];
  expect(pickCurrency(items, "USD", "CAD")).toBe("USD");
  expect(pickCurrency(items, "EUR", "CAD")).toBe("CAD");
  expect(pickCurrency([items[0]], undefined, "CAD")).toBe("USD");
  const date = (item_id: string, on: string, currency = "CAD") => ({ item_id, date: on, cost: 1, currency, expected: false, kept: false });
  const figures = {
    today: "2026-12-30",
    items,
    dates: [date("a", "2027-01-05", "USD"), date("b", "2027-01-29"), date("late", "2027-01-02")],
  };
  expect(ids(dueBy(figures, "2027-01-29", "CAD"))).toEqual(["b"]);
  expect(ids(dueBy(figures, "2027-01-28", "CAD"))).toEqual([]);
});
