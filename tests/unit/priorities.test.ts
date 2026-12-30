import { describe, expect, it } from "vitest";
import { readiness, riskLevel, sameDay } from "@/lib/dashboard/priorities";
import type { FigureItem } from "@/lib/dashboard/figures";

const item = (id: string, more: Partial<FigureItem> = {}): FigureItem => ({
  id, name: id, category: "other", due_type: "renewal", currency: "CAD", cost: 10, yearly_cost: null,
  repeats: false, auto_renew: false, state: "active", status: "upcoming", due_date: "2027-03-01",
  days_left: 61, pending_reminders: 1, cancelled: false, ...more,
});

describe("riskLevel", () => {
  const level = (more: Partial<FigureItem>) => riskLevel(item("a", more))?.level;

  it("is high for an overdue item, whatever else holds", () => {
    expect(riskLevel(item("a", { status: "overdue", days_left: -1 }))).toEqual({ level: "high", reasons: ["overdue"] });
  });

  it("counts due within 30 days, no reminder ahead and an important category", () => {
    expect(riskLevel(item("a"))).toEqual({ level: "low", reasons: [] });
    expect(level({ days_left: 31 })).toBe("low");
    expect(riskLevel(item("a", { days_left: 30 }))).toEqual({ level: "medium", reasons: ["soon"] });
    expect(level({ pending_reminders: 0 })).toBe("medium");
    expect(level({ category: "insurance" })).toBe("medium");
    expect(riskLevel(item("a", { category: "personal_documents", pending_reminders: 0 }))).toEqual({
      level: "high",
      reasons: ["noReminder", "important"],
    });
    expect(level({ category: "vehicle_documents", days_left: 0 })).toBe("high");
    expect(level({ category: "memberships", days_left: 3, pending_reminders: 0 })).toBe("high");
  });

  it("takes the user's level over the rule, and says so", () => {
    expect(riskLevel(item("a", { status: "overdue" }), "low")).toEqual({ level: "low", reasons: ["chosen"] });
  });

  it("gives no level to an item that is not active", () => {
    expect(riskLevel(item("a", { state: "paused" }), "high")).toBeNull();
    expect(riskLevel(item("a", { state: "ended" }))).toBeNull();
  });
});

describe("readiness", () => {
  it("is the share of active items with a reminder ahead, not overdue and a known cost", () => {
    const found = readiness([
      item("ready"),
      item("free", { cost: 0 }),
      item("silent", { pending_reminders: 0 }),
      item("late", { status: "overdue", cost: null }),
      item("gone", { state: "ended", pending_reminders: 0, cost: null }),
    ]);
    expect(found.score).toBe(50);
    expect([found.ready, found.total]).toEqual([2, 4]);
    expect(found.lacking.map(({ item, missing }) => [item.id, missing])).toEqual([
      ["late", ["overdue", "noCost"]],
      ["silent", ["noReminder"]],
    ]);
  });

  it("has no score without an active item, and never rounds up to 100", () => {
    expect(readiness([]).score).toBeNull();
    const many = Array.from({ length: 199 }, (_, i) => item(`r${i}`));
    expect(readiness([...many, item("late", { status: "overdue" })]).score).toBe(99);
  });
});

describe("sameDay", () => {
  const due = (item_id: string, date: string) => ({ item_id, date });
  const items = ["a", "b", "c", "d"].map((id) => item(id));

  it("lists the coming days with three or more items", () => {
    const found = sameDay("2027-01-01", items, [
      due("a", "2027-03-01"), due("b", "2027-03-01"), due("c", "2027-03-01"), due("d", "2027-03-01"),
      due("c", "2027-02-01"), due("b", "2027-02-01"), due("a", "2027-02-01"),
      due("a", "2027-04-01"), due("b", "2027-04-01"),
      due("a", "2026-12-31"), due("b", "2026-12-31"), due("c", "2026-12-31"),
    ]);
    expect(found.map((day) => [day.date, day.items.map((each) => each.id)])).toEqual([
      ["2027-02-01", ["a", "b", "c"]],
      ["2027-03-01", ["a", "b", "c", "d"]],
    ]);
  });

  it("counts an item once and leaves out what is not active", () => {
    const dates = [due("a", "2027-02-01"), due("a", "2027-02-01"), due("b", "2027-02-01"), due("x", "2027-02-01")];
    expect(sameDay("2027-01-01", [...items, item("x", { state: "paused" })], dates)).toEqual([]);
  });
});
