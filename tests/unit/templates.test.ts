import { describe, expect, it } from "vitest";
import { templateItems, templates } from "@/lib/items/templates";

const sets = { short: [3, 1], long: [30, 7], documents: [180, 90] };
const options = { name: (key: string) => `name of ${key}`, sets, today: "2027-01-10" };
const id = "3f0c2b1a-9d4e-4a6b-8c2f-1e5d7a9b0c3d";
const other = "7a1d9e3c-2b4f-4c8a-9e1d-5f6a7b8c9d0e";

function form(values: [string, string][]) {
  const data = new FormData();
  for (const [key, value] of values) data.append(key, value);
  return data;
}

describe("templateItems", () => {
  it("adds only the ticked rows, with their dates, repeats and reminders", () => {
    const data = form([
      ["pick", "homeInsurance"], ["date_homeInsurance", "2027-03-01"], ["id_homeInsurance", id],
      ["pick", "mailForwarding"], ["date_mailForwarding", "2027-01-10"], ["id_mailForwarding", other],
      ["date_internet", "2027-02-01"],
    ]);
    const result = templateItems("move", data, options);
    if (!("items" in result)) throw new Error(result.error);
    expect(result.items).toHaveLength(2);
    expect(result.items[0]).toMatchObject({
      p_id: id, p_name: "name of homeInsurance", p_category: "insurance", p_due_type: "renewal", p_due_date: "2027-03-01",
      p_recurrence_unit: "year", p_recurrence_interval: 1, p_auto_renew: false,
      p_reminders: [{ days_before: 30 }, { days_before: 7 }],
    });
    expect(result.items[1]).toMatchObject({ p_id: other, p_category: "other", p_due_type: "expiration", p_recurrence_unit: null });
  });

  it("names the ticked rows whose date is missing, wrong or past", () => {
    const data = form([
      ["pick", "carInsurance"], ["id_carInsurance", id],
      ["pick", "registration"], ["date_registration", "2027-01-09"], ["id_registration", other],
      ["pick", "roadside"], ["date_roadside", "2027-02-30"], ["id_roadside", id],
    ]);
    expect(templateItems("car", data, options)).toEqual({ error: "date", keys: ["carInsurance", "registration", "roadside"] });
  });

  it("says when nothing is ticked", () => {
    expect(templateItems("car", form([["date_carInsurance", "2027-03-01"]]), options)).toEqual({ error: "none" });
  });

  it("refuses an unknown list and an id that is not one", () => {
    const data = form([["pick", "carInsurance"], ["date_carInsurance", "2027-03-01"], ["id_carInsurance", "1"]]);
    expect(templateItems("car", data, options)).toEqual({ error: "failed" });
    expect(templateItems("toString", data, options)).toEqual({ error: "failed" });
  });

  it("keeps each key in one list only, so form fields never collide", () => {
    const keys = Object.values(templates).flat().map((row) => row.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
