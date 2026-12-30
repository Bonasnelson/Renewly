import { expect, test } from "vitest";
import { daysBetween, parseFilters, parseItem, parseNamedSet, suggestedDays, todayIn } from "@/lib/items/items";

const sets = { documents: [180, 90, 30], long: [30, 14, 7, 1], short: [3, 1] };

const form = (values: Record<string, string> = {}, reminders: string[] = []) => {
  const data = new FormData();
  const all = { name: " Passport ", category: "personal_documents", due_type: "expiration", due_date: "2027-03-31", ...values };
  for (const [key, value] of Object.entries(all)) data.set(key, value);
  for (const reminder of reminders) data.append("reminder", reminder);
  return data;
};

test("a full form becomes what the database takes", () => {
  const data = form(
    { cost: "1 234,5", currency: "USD", repeat: "custom", every: "2", unit: "year", auto_renew: "on", notes: "a\r\nb", extra_date: "2027-02-10" },
    ["b:30@09:00", "d:2027-01-05@07:30", "b:7"],
  );
  expect(parseItem(data).item).toEqual({
    p_name: "Passport",
    p_category: "personal_documents",
    p_due_type: "expiration",
    p_due_date: "2027-03-31",
    p_description: "",
    p_notes: "a\nb",
    p_cost: 1234.5,
    p_currency: "USD",
    p_recurrence_unit: "year",
    p_recurrence_interval: 2,
    p_auto_renew: true,
    p_terms: { notice_days: null, contract_end: null, free_trial: false, intro_ends: null, price_after: null },
    p_reminders: [{ days_before: 30, time: "09:00" }, { date: "2027-01-05", time: "07:30" }, { days_before: 7 }, { date: "2027-02-10" }],
  });
});

test("an empty cost is unknown, never 0, and a one-time item cannot renew itself", () => {
  const { item } = parseItem(form({ cost: "", auto_renew: "on" }));
  expect(item).toMatchObject({ p_cost: null, p_recurrence_unit: null, p_recurrence_interval: null, p_auto_renew: false });
});

test.each([
  ["name", { name: "  " }],
  ["name", { name: "x".repeat(121) }],
  ["category", { category: "pets" }],
  ["due_type", { due_type: "" }],
  ["due_date", { due_date: "2027-02-30" }],
  ["due_date", { due_date: "" }],
  ["cost", { cost: "-1" }],
  ["cost", { cost: "12.345" }],
  ["every", { repeat: "custom", every: "6", unit: "day" }],
  ["every", { repeat: "custom", every: "61", unit: "month" }],
])("a wrong %s is named: %o", (field, values) => {
  expect(parseItem(form(values as Record<string, string>)).errors).toEqual([field]);
});

test("notice period, contract end and free trial are kept; 0 days of notice is not \"none\"", () => {
  const { item } = parseItem(form({ notice_days: "0", contract_end: "2028-02-29", free_trial: "on" }));
  expect(item?.p_terms).toEqual({ notice_days: 0, contract_end: "2028-02-29", free_trial: true, intro_ends: null, price_after: null });
});

test("an introductory price keeps its end date and the price after it, 0 included", () => {
  const { item } = parseItem(form({ intro_ends: "2027-03-31", price_after: "0" }));
  expect(item?.p_terms).toMatchObject({ intro_ends: "2027-03-31", price_after: 0 });
});

test.each([
  ["notice_days", { notice_days: "366" }],
  ["notice_days", { notice_days: "-1" }],
  ["notice_days", { notice_days: "1.5" }],
  ["contract_end", { contract_end: "2027-02-29" }],
  ["intro_ends", { price_after: "12" }],
  ["intro_ends", { intro_ends: "2027-02-29", price_after: "12" }],
  ["price_after", { intro_ends: "2027-03-31" }],
  ["price_after", { intro_ends: "2027-03-31", price_after: "-2" }],
])("a wrong %s is named: %o", (field, values) => {
  expect(parseItem(form(values as Record<string, string>)).errors).toEqual([field]);
});

test("a reminder value the form never sends is refused", () => {
  expect(parseItem(form({}, ["b:0"])).errors).toEqual(["reminders"]);
  expect(parseItem(form({}, ["d:soon"])).errors).toEqual(["reminders"]);
});

test.each([
  ["personal_documents", "year", 10, false, [180, 90, 30]],
  ["personal_documents", "month", 1, false, [3, 1]],
  ["insurance", null, null, false, [30, 14, 7, 1]],
  ["subscriptions", "month", 1, true, [3]],
  ["subscriptions", "month", 2, true, [30, 14, 7, 1]],
  ["other", "day", 59, false, [3, 1]],
  ["other", "day", 60, false, [30, 14, 7, 1]],
  ["other", "week", 9, false, [30, 14, 7, 1]],
] as const)("%s every %s %s (self %s) suggests %j", (category, unit, interval, auto, days) => {
  expect(suggestedDays(category, unit, interval, auto, sets)).toEqual(days);
});

test("today is the user's day, not the server's", () => {
  const lateEvening = new Date("2027-01-01T02:30:00Z");
  expect(todayIn("America/Toronto", lateEvening)).toBe("2026-12-31");
  expect(todayIn("Europe/Paris", lateEvening)).toBe("2027-01-01");
});

test("days between dates cross a month and a year", () => {
  expect(daysBetween("2026-12-30", "2027-01-02")).toBe(3);
  expect(daysBetween("2027-03-01", "2027-02-27")).toBe(-2);
});

test("only known filters reach the database", () => {
  expect(parseFilters({ q: " gym ", category: "memberships", type: "billing", status: "overdue", sort: "cost", page: "3" })).toEqual(
    { q: "gym", category: "memberships", type: "billing", status: "overdue", sort: "cost", page: 3 },
  );
  expect(parseFilters({ category: "x", type: "y", status: "z", sort: "id", page: "-2", q: ["a", "b"] })).toEqual(
    { q: "", category: "", type: "", status: "", sort: "date", page: 1 },
  );
});

test.each([
  [{ name: " Passport ", days: "30, 180 90", time: "" }, { name: "Passport", days: [180, 90, 30], time: null }],
  [{ name: "é".repeat(40), days: "1", time: "07:30" }, { name: "é".repeat(40), days: [1], time: "07:30" }],
  [{ name: "  ", days: "7", time: "" }, "name"],
  [{ name: "é".repeat(41), days: "7", time: "" }, "name"],
  [{ name: "A", days: " ", time: "" }, "days"],
  [{ name: "A", days: "0, 7", time: "" }, "days"],
  [{ name: "A", days: "7", time: "25:00" }, "failed"],
])("the reminder set form %j gives %j", (values, expected) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) data.set(key, value);
  expect(parseNamedSet(data)).toEqual(expected);
});
