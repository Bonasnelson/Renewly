import { describe, expect, it } from "vitest";
import { csv } from "@/lib/export/csv";
import { duplicateKey, itemColumns, parseImport, pickRows } from "@/lib/import/items";

const sets = { short: [3], long: [30, 7], documents: [180] };
const read = (text: string, existing: string[] = []) =>
  parseImport(new TextEncoder().encode(text), { existing: new Set(existing), sets });
const rows = (text: string, existing?: string[]) => {
  const result = read(text, existing);
  if ("error" in result) throw new Error(result.error);
  return result.rows;
};

describe("CSV import", () => {
  it("reads a row and gives it the suggested type and reminders", () => {
    const [row] = rows("name,category,due_date,cost\nCar,insurance,2027-03-01,980.5\n");
    expect(row).toMatchObject({
      line: 2,
      duplicate: false,
      item: { p_name: "Car", p_due_type: "renewal", p_cost: 980.5, p_currency: null, p_reminders: [{ days_before: 30 }, { days_before: 7 }] },
    });
  });

  it("reads semicolons, quotes, a comma for cents and a line break inside a field", () => {
    const result = rows('﻿name;category;due_date;cost;notes\r\n"Gym ""Plus""";memberships;2027-01-31;"1 234,50";"a\nb"\r\nNext;other;2027-02-01;;\r\n');
    expect(result[0]).toMatchObject({ line: 2, item: { p_name: 'Gym "Plus"', p_cost: 1234.5, p_notes: "a\nb" } });
    expect(result[1]).toMatchObject({ line: 4, item: { p_name: "Next", p_cost: null } });
  });

  it("names what is wrong on each refused row", () => {
    const [bad, money, auto] = rows(
      "name,category,due_date,currency,auto_renew,repeat_unit,repeat_every\n,boats,2027-02-30,,,,\nA,other,2027-01-01,GBP,,,\nB,other,2027-01-01,,yes,,\n",
    );
    expect(bad).toEqual({ line: 2, errors: ["name", "category", "due_date"] });
    expect(money).toEqual({ line: 3, errors: ["currency"] });
    expect(auto).toEqual({ line: 4, errors: ["auto_renew"] });
  });

  it("reads the notice period, contract end and free trial", () => {
    const [set, none, wrong] = rows(
      "name,category,due_date,notice_days,contract_end,free_trial\nA,other,2027-01-31,30,2028-01-31,oui\nB,other,2027-01-31,,,no\nC,other,2027-01-31,400,2027-02-30,maybe\n",
    );
    expect(set).toMatchObject({ item: { p_terms: { notice_days: 30, contract_end: "2028-01-31", free_trial: true } } });
    expect(none).toMatchObject({ item: { p_terms: { notice_days: null, contract_end: null, free_trial: false } } });
    expect(wrong).toEqual({ line: 4, errors: ["notice_days", "contract_end", "free_trial"] });
  });

  it("reads a repeat", () => {
    const [monthly, days] = rows("name,category,due_date,repeat_unit,repeat_every,auto_renew\nA,subscriptions,2027-01-01,month,,oui\nB,other,2027-01-01,day,3,\n");
    expect(monthly).toMatchObject({ item: { p_recurrence_unit: "month", p_recurrence_interval: 1, p_auto_renew: true } });
    expect(days).toEqual({ line: 3, errors: ["every"] });
  });

  it("marks a row that matches an item or an earlier row", () => {
    const result = rows("name,category,due_date\nCar,insurance,2027-03-01\nHome,insurance,2027-03-01\nhome,insurance,2027-03-01\n", [
      duplicateKey("CAR", "insurance", "2027-03-01"),
    ]);
    expect(result.map((row) => "duplicate" in row && row.duplicate)).toEqual([true, false, true]);
  });

  it("keeps a formula as text and takes off the export's guard", () => {
    const file = csv([...itemColumns], [["=1+1", "other", "2027-01-01"]]);
    expect(rows(file)[0]).toMatchObject({ item: { p_name: "=1+1" } });
  });

  it("refuses a file it cannot read whole", () => {
    expect(read("")).toEqual({ error: "empty" });
    expect(read("name,category\nA,other\n")).toEqual({ error: "columns" });
    expect(read('name,category,due_date\n"A,other,2027-01-01\n')).toEqual({ error: "quotes" });
    expect(read(`name,category,due_date\n${"A,other,2027-01-01\n".repeat(501)}`)).toEqual({ error: "rows" });
    expect(parseImport(new Uint8Array([0x6e, 0xe9]), { existing: new Set(), sets })).toEqual({ error: "encoding" });
    expect(parseImport(new Uint8Array(1_000_001), { existing: new Set(), sets })).toEqual({ error: "size" });
  });
});

describe("the rows chosen to be saved", () => {
  const file = () => rows("name,category,due_date\nA,other,2027-01-01\nB,boats,2027-01-02\nC,other,2027-01-03\n");
  const one = "11111111-1111-4111-8111-111111111111";
  const two = "22222222-2222-4222-8222-222222222222";

  it("takes the chosen lines under the ids the report gave them", () => {
    expect(pickRows(file(), [{ line: 4, id: two }, { line: 2, id: one }])).toMatchObject([
      { p_id: two, p_name: "C" },
      { p_id: one, p_name: "A" },
    ]);
  });

  it.each([
    ["no line", []],
    ["not a list", { line: 2, id: one }],
    ["a refused line", [{ line: 3, id: one }]],
    ["a line that is not there", [{ line: 9, id: one }]],
    ["an id that is not one", [{ line: 2, id: "x" }]],
    ["the same line twice", [{ line: 2, id: one }, { line: 2, id: two }]],
    ["the same id twice", [{ line: 2, id: one }, { line: 4, id: one }]],
    ["nothing", null],
  ])("refuses %s", (_, chosen) => {
    expect(pickRows(file(), chosen)).toBeNull();
  });
});
