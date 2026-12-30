import { describe, expect, it } from "vitest";
import type { PlanEntry } from "@/lib/calendar/entries";
import { timeline } from "@/lib/calendar/timeline";

const entry = (on_date: string, more: Partial<PlanEntry> = {}): PlanEntry => ({
  kind: "due", on_date, item_id: on_date, name: on_date, category: "other", reminder_id: null, ...more,
});

describe("timeline", () => {
  it("lists what is overdue apart, then twelve months ahead by month, without reminders", () => {
    const result = timeline(
      [
        entry("2026-12-20"),
        entry("2026-12-21", { kind: "contract_end" }),
        entry("2027-01-10"),
        entry("2027-01-12", { kind: "reminder", reminder_id: "r" }),
        entry("2027-03-02", { kind: "expected" }),
        entry("2028-01-09"),
        entry("2028-01-10"),
      ],
      "2027-01-10",
    );
    expect(result.overdue.map((one) => one.on_date)).toEqual(["2026-12-20"]);
    expect(result.months.map(({ month, entries }) => [month, entries.map((one) => one.on_date)])).toEqual([
      ["2027-01", ["2027-01-10"]],
      ["2027-03", ["2027-03-02"]],
      ["2028-01", ["2028-01-09"]],
    ]);
  });

  it("does not call a kept date that has passed overdue", () => {
    expect(timeline([entry("2027-01-01", { kept: true })], "2027-01-10")).toEqual({ overdue: [], months: [] });
  });
});
