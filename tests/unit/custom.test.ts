import { describe, expect, it } from "vitest";
import { parseCategory, parseField } from "@/lib/items/custom";
import { parseItem } from "@/lib/items/items";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  const all = { name: "Lease", category: "other", due_type: "renewal", due_date: "2027-03-31", ...values };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  return data;
};

describe("parseCategory", () => {
  it("takes a name, and only the colours and icons offered", () => {
    expect(parseCategory(form({ name: " Cottage ", colour: "accent", icon: "home" }))).toEqual({ name: "Cottage", colour: "accent", icon: "home" });
    expect(parseCategory(form({ name: " ", colour: "accent", icon: "home" }))).toBe("name");
    expect(parseCategory(form({ name: "x".repeat(41), colour: "accent", icon: "home" }))).toBe("name");
    expect(parseCategory(form({ colour: "warning", icon: "home" }))).toBe("failed");
    expect(parseCategory(form({ colour: "accent", icon: "<svg>" }))).toBe("failed");
  });
});

describe("parseField", () => {
  it("takes a name and one of four types", () => {
    expect(parseField(form({ name: "Plate", type: "text" }))).toEqual({ name: "Plate", type: "text" });
    expect(parseField(form({ name: "", type: "text" }))).toBe("name");
    expect(parseField(form({ name: "Plate", type: "file" }))).toBe("failed");
  });
});

describe("what the item form adds to the terms", () => {
  const terms = (values: Record<string, string>) => parseItem(form(values));
  const field = "11111111-1111-4111-8111-111111111111";

  it("is absent when the form has no such input, so nothing saved is cleared", () => {
    expect(Object.keys(terms({}).item!.p_terms).sort()).toEqual(["contract_end", "free_trial", "intro_ends", "notice_days", "price_after"]);
  });

  it("is sent as typed, and empty clears", () => {
    expect(terms({ provider: " Bell ", cancel_steps: "Call\r\nAsk", cancel_url: "https://example.com/stop", risk: "high", custom_category_id: field, [`field_${field}`]: " 12,5 " }).item!.p_terms).toMatchObject({
      provider: "Bell", cancel_steps: "Call\nAsk", cancel_url: "https://example.com/stop", risk: "high", custom_category_id: field, fields: { [field]: "12,5" },
    });
    expect(terms({ provider: "", cancel_url: "", risk: "", custom_category_id: "", [`field_${field}`]: "" }).item!.p_terms).toMatchObject({
      provider: "", cancel_url: "", risk: null, custom_category_id: null, fields: { [field]: "" },
    });
  });

  it("takes a number field with a comma or a point, within what the database takes", () => {
    const number = (value: string) => terms({ [`field_${field}`]: value, number_field: field });
    expect(number(" 12,5 ").item!.p_terms.fields).toEqual({ [field]: "12.5" });
    expect(number("").item!.p_terms.fields).toEqual({ [field]: "" });
    for (const wrong of ["twelve", "1e5", "1.23456", "1234567890123"]) expect(number(wrong).errors).toEqual(["fields"]);
  });

  it.each([
    ["provider", { provider: "x".repeat(81) }],
    ["cancel_steps", { cancel_steps: "x".repeat(1001) }],
    ["cancel_url", { cancel_url: "javascript:alert(1)" }],
    ["cancel_url", { cancel_url: "https://a b" }],
    ["risk", { risk: "extreme" }],
    ["custom_category_id", { custom_category_id: "1" }],
    ["fields", { [`field_${field}`]: "x".repeat(201) }],
    ["fields", { field_1: "a" }],
  ])("refuses a wrong %s", (name, values) => {
    expect(terms(values as Record<string, string>).errors).toEqual([name]);
  });
});
