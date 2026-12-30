import { describe, expect, it } from "vitest";
import { addMonths, forecast } from "@/lib/forecast/forecast";

const item = (id: string, cost: number | null, more: object = {}) => ({ id, cost, currency: "CAD", status: "upcoming", ...more });
const on = (item_id: string, date: string) => ({ item_id, date });

describe("forecast", () => {
  it("adds up each window, its edges included", () => {
    const result = forecast(
      {
        today: "2027-01-31",
        items: [item("a", 0.1), item("b", 0.2), item("c", 100)],
        dates: [on("a", "2027-01-31"), on("b", "2027-03-02"), on("c", "2027-05-01"), on("c", "2027-07-31"), on("c", "2028-02-01")],
      },
      "CAD",
    );
    expect(result).toMatchObject({ days30: 0.3, days90: 100.3, months6: 200.3, months12: 200.3, unknown: 0 });
    expect(result.months).toHaveLength(13);
    expect(result.months.slice(0, 4)).toEqual([
      { month: "2027-01", total: 0.1 },
      { month: "2027-02", total: 0 },
      { month: "2027-03", total: 0.2 },
      { month: "2027-04", total: 0 },
    ]);
  });

  it("leaves out overdue items and other currencies, and counts unknown costs once", () => {
    const result = forecast(
      {
        today: "2027-01-01",
        items: [item("late", 50, { status: "overdue" }), item("usd", 60, { currency: "USD" }), item("x", null)],
        dates: [on("late", "2027-01-05"), on("usd", "2027-01-05"), on("x", "2027-01-05"), on("x", "2027-02-05")],
      },
      "CAD",
    );
    expect(result).toMatchObject({ months12: 0, unknown: 1 });
  });

  it("ends a month window on the last day of a shorter month", () => {
    expect(addMonths("2027-08-31", 6)).toBe("2028-02-29");
    expect(addMonths("2027-12-15", 1)).toBe("2028-01-15");
  });
});
