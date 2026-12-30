import { expect, test } from "vitest";
import { parseRule, parseStepName } from "@/lib/items/rules";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ category: "", due_type: "", cost_over: "", currency: "CAD", days_before: "30", ...values })) data.set(name, value);
  return data;
};

test("an empty condition matches every item, and a currency counts only with an amount", () => {
  expect(parseRule(form({}))).toEqual({ category: null, due_type: null, cost_over: null, currency: null, days_before: 30, repeat_daily: false });
});

test("a full rule, with a French decimal comma and the day itself", () => {
  expect(parseRule(form({ category: "insurance", due_type: "renewal", cost_over: "100,50", currency: "EUR", days_before: "0", repeat_daily: "on" }))).toEqual({
    category: "insurance",
    due_type: "renewal",
    cost_over: 100.5,
    currency: "EUR",
    days_before: 0,
    repeat_daily: true,
  });
});

test.each([
  ["days", { days_before: "" }],
  ["days", { days_before: "366" }],
  ["days", { days_before: "-1" }],
  ["cost", { cost_over: "ten" }],
  ["failed", { cost_over: "10", currency: "BTC" }],
  ["failed", { category: "everything" }],
  ["failed", { due_type: "now" }],
])("a rule with a wrong part is refused as %s: %o", (problem, values) => {
  expect(parseRule(form(values as Record<string, string>))).toBe(problem);
});

test("a step name is trimmed and holds 1 to 120 characters", () => {
  expect(parseStepName("  Send the form  ")).toBe("Send the form");
  expect(parseStepName("   ")).toBeNull();
  expect(parseStepName("x".repeat(121))).toBeNull();
  expect(parseStepName(null)).toBeNull();
});
