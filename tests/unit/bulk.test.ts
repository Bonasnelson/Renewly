import { describe, expect, it } from "vitest";
import { parseBulk } from "@/lib/items/bulk";

const one = "11111111-1111-4111-8111-111111111111";
const two = "22222222-2222-4222-8222-222222222222";

function form(entries: [string, string][]) {
  const data = new FormData();
  for (const [name, value] of entries) data.append(name, value);
  return data;
}

const picked: [string, string][] = [["item", `${one}:3`], ["item", `${two}:1`]];
const parse = (action: string, ...more: [string, string][]) => parseBulk(form([...picked, ["action", action], ...more]));

describe("parseBulk", () => {
  it("reads the picked items with their versions", () => {
    expect(parse("archive")).toEqual({ action: "archive", items: [{ id: one, version: 3 }, { id: two, version: 1 }], value: null });
  });

  it("takes a category from the list only", () => {
    expect(parse("category", ["category", "insurance"])).toMatchObject({ value: "insurance" });
    expect(parse("category", ["category", "cars"])).toBe("failed");
  });

  it("moves by whole days, forwards or back, never by none", () => {
    expect(parse("move_dates", ["days", "-3650"])).toMatchObject({ value: -3650 });
    expect(parse("move_dates", ["days", "7"])).toMatchObject({ value: 7 });
    for (const days of ["0", "", "3651", "1.5", "1e3"]) expect(parse("move_dates", ["days", days])).toBe("days");
  });

  it("turns typed days into reminders, with the time of a set when there is one", () => {
    expect(parse("reminders", ["reminder_days", "7, 30"])).toMatchObject({ value: [{ days_before: 30 }, { days_before: 7 }] });
    expect(parse("reminders", ["reminder_days", "30"], ["time", "08:30"])).toMatchObject({ value: [{ days_before: 30, time: "08:30" }] });
    // Nothing typed would take every reminder off.
    for (const days of ["", "0", "soon"]) expect(parse("reminders", ["reminder_days", days])).toBe("reminders");
    expect(parse("reminders", ["reminder_days", "30"], ["time", "25:00"])).toBe("failed");
  });

  it("refuses an unknown action, no items, more than 100 and a twice-picked item", () => {
    expect(parse("sell")).toBe("failed");
    expect(parseBulk(form([["action", "delete"]]))).toBe("failed");
    const many = Array.from({ length: 101 }, (_, n): [string, string] => ["item", `${one.slice(0, -3)}${100 + n}:1`]);
    expect(parseBulk(form([...many, ["action", "delete"]]))).toBe("failed");
    expect(parseBulk(form([...many.slice(1), ["action", "delete"]]))).toMatchObject({ action: "delete" });
    expect(parseBulk(form([...picked, ...picked, ["action", "delete"]]))).toBe("failed");
  });

  it("refuses an item without a version or with a bad id", () => {
    for (const item of [one, `${one}:x`, `${one}:0`, "1:1"]) {
      expect(parseBulk(form([["item", item], ["action", "delete"]]))).toBe("failed");
    }
  });
});
