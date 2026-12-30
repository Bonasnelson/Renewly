import { describe, expect, it } from "vitest";
import { calendarRange, toEvents, type PlanEntry } from "@/lib/calendar/entries";

const entry = (kind: PlanEntry["kind"], more: Partial<PlanEntry> = {}): PlanEntry => ({
  kind,
  on_date: "2027-02-10",
  item_id: "item-1",
  name: "Lease",
  category: "other",
  reminder_id: null,
  ...more,
});

describe("calendar entries", () => {
  it("only reminders can be dragged", () => {
    const events = toEvents([entry("due"), entry("reminder", { reminder_id: "r1" }), entry("expected")], "");
    expect(events.map((event) => event.editable)).toEqual([false, true, false]);
  });

  it("gives each entry its own id, and a reminder the id it is moved by", () => {
    const events = toEvents(
      [entry("due"), entry("expected", { on_date: "2028-02-10" }), entry("reminder", { reminder_id: "r1" })],
      "",
    );
    expect(events.map((event) => event.id)).toEqual(["due-item-1-2027-02-10", "expected-item-1-2028-02-10", "r1"]);
  });

  it("keeps only the chosen category", () => {
    const events = toEvents([entry("due"), entry("due", { category: "insurance", name: "Car" })], "insurance");
    expect(events.map((event) => event.title)).toEqual(["Car"]);
  });

  it("reaches two months back and past 24 months ahead, within what the database accepts", () => {
    expect(calendarRange("2027-01-01")).toEqual({ from: "2026-10-31", to: "2029-01-05" });
  });
});
