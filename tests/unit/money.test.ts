import { expect, test } from "vitest";
import { monthlySpending, parsePayment, priceHistory } from "@/lib/items/money";
import { withDueCosts } from "@/lib/dashboard/figures";

const change = (id: number, cost: number | null, currency = "CAD") => ({ id, cost, currency, changed_on: "2027-01-01" });

test("each price carries the change in percent from the one before, newest first", () => {
  expect(priceHistory([change(1, 10), change(2, 12), change(3, 9)]).map((each) => [each.cost, each.percent])).toEqual([
    [9, -25],
    [12, 20],
    [10, null],
  ]);
});

test("no percent across currencies, from nothing or from zero", () => {
  const found = priceHistory([change(1, 0), change(2, 5), change(3, 6, "USD"), change(4, null, "USD"), change(5, 7, "USD")]);
  expect(found.map((each) => each.percent)).toEqual([null, null, null, null, null]);
});

const due = "0b1f6a2e-8a10-4c55-9a36-2f7f3f1f5a11";
const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries({ occurrence: due, amount: "12,50", paid_on: "2027-03-01", ...values })) data.set(name, value);
  return data;
};

test("a payment is read with its French decimal comma, paid today included", () => {
  expect(parsePayment(form({}), "2027-03-01")).toEqual({ occurrence: due, amount: 12.5, paidOn: "2027-03-01" });
});

test.each([
  ["amount", { amount: "" }],
  ["amount", { amount: "-3" }],
  ["date", { paid_on: "2027-03-02" }],
  ["date", { paid_on: "" }],
  ["failed", { occurrence: "1 or 1=1" }],
])("a payment with a wrong part is refused as %s: %o", (problem, values) => {
  expect(parsePayment(form(values as Record<string, string>), "2027-03-01")).toBe(problem);
});

const items = [
  { id: "a", cost: 30, currency: "CAD", state: "active" },
  { id: "b", cost: 99, currency: "USD", state: "active" },
  { id: "c", cost: 50, currency: "CAD", state: "paused" },
];
const occurrence = (item_id: string, due_date: string, outcome: string | null, cost: number | null = null) => ({
  item_id,
  due_date,
  outcome,
  cost,
  currency: outcome ? "CAD" : null,
});
const payment = (item_id: string, amount: number, paid_on: string, currency = "CAD") => ({ item_id, amount, paid_on, currency });

test("by month: what was due beside what was paid, one currency, newest month first", () => {
  const found = monthlySpending(
    items,
    [
      occurrence("a", "2027-02-10", "renewed", 0.1),
      occurrence("a", "2027-02-20", "renewed", 0.2),
      occurrence("a", "2027-03-05", null), // still open: the item's price
      occurrence("a", "2027-03-06", "cancelled", 500),
      occurrence("a", "2027-03-07", "no_action", 500),
      occurrence("b", "2027-03-08", null), // another currency
      occurrence("c", "2027-03-09", null), // paused: nothing expected
      occurrence("z", "2027-03-10", "renewed", 500), // filtered out
    ],
    [payment("a", 28, "2027-03-01"), payment("a", 7, "2027-01-15"), payment("b", 1, "2027-03-02", "USD"), payment("z", 9, "2027-03-03")],
    "CAD",
  );
  expect(found).toEqual({
    months: [
      { month: "2027-03", due: 30, paid: 28 },
      { month: "2027-02", due: 0.3, paid: null },
      { month: "2027-01", due: null, paid: 7 },
    ],
    unknown: 0,
  });
});

test("by month: a date with no price is counted apart, never as zero", () => {
  const free = [{ id: "a", cost: null, currency: "CAD", state: "active" }];
  expect(monthlySpending(free, [occurrence("a", "2027-03-05", null), occurrence("a", "2027-02-05", "renewed")], [], "CAD")).toEqual({ months: [], unknown: 2 });
});

test("by month: an open date after the introductory price ends is due at the price after it", () => {
  const figures = {
    today: "2027-01-05",
    // 10 until the end of January, 20 after it; the open date is in February.
    items: [{ id: "a", cost: 10, currency: "CAD", state: "active" }, { id: "b", cost: 7, currency: "CAD", state: "active" }],
    dates: [
      { item_id: "a", date: "2027-02-15", cost: 20, currency: "CAD", expected: false, kept: false },
      { item_id: "a", date: "2027-03-15", cost: 99, currency: "CAD", expected: true, kept: false },
      { item_id: "b", date: "2027-02-01", cost: 3, currency: "CAD", expected: false, kept: true },
    ],
  };
  const found = monthlySpending(withDueCosts(figures).items, [occurrence("a", "2027-02-15", null), occurrence("b", "2027-04-01", null)], [], "CAD");
  expect(found.months).toEqual([
    { month: "2027-04", due: 7, paid: null },
    { month: "2027-02", due: 20, paid: null },
  ]);
});
