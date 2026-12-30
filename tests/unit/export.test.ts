import { describe, expect, it } from "vitest";
import { itemsCsv, occurrencesCsv, type ExportData } from "@/lib/export/data";
import { parseImport } from "@/lib/import/items";

const item = {
  id: "a",
  name: "=Car",
  category: "insurance",
  due_type: "renewal",
  description: "Full cover, two drivers",
  notes: "",
  cost: 980.5,
  currency: "CAD",
  recurrence_unit: "year",
  recurrence_interval: 1,
  auto_renew: true,
  notice_days: 30,
  contract_end: "2028-03-01",
  free_trial: true,
  ended_at: null,
  archived_at: null,
};
const data: ExportData = {
  items: [item, { ...item, id: "b", name: "Gym", recurrence_unit: null, recurrence_interval: null, auto_renew: false, cost: null, notice_days: null, contract_end: null, free_trial: false, ended_at: "2026-05-02T10:00:00+00:00" }],
  occurrences: [
    { item_id: "a", due_date: "2026-03-01", outcome: "renewed", resolved_on: "2026-02-20", cost: 950, currency: "CAD" },
    { item_id: "a", due_date: "2027-03-01", outcome: null, resolved_on: null, cost: null, currency: null },
    { item_id: "b", due_date: "2026-05-01", outcome: "cancelled", resolved_on: "2026-05-02", cost: null, currency: null },
  ],
};

const lines = (text: string) => text.replace("﻿", "").split("\r\n").filter(Boolean);

describe("data export", () => {
  it("writes items with their open date, or the last one once ended", () => {
    expect(lines(itemsCsv(data))).toEqual([
      "name,category,due_date,due_type,cost,currency,repeat_unit,repeat_every,auto_renew,description,notes,notice_days,contract_end,free_trial,ended_at,archived_at,item_id",
      `'=Car,insurance,2027-03-01,renewal,980.5,CAD,year,1,yes,"Full cover, two drivers",,30,2028-03-01,yes,,,a`,
      `Gym,insurance,2026-05-01,renewal,,CAD,,,no,"Full cover, two drivers",,,,no,2026-05-02T10:00:00+00:00,,b`,
    ]);
  });

  it("writes every date of every item with its outcome", () => {
    expect(lines(occurrencesCsv(data))).toEqual([
      "item_id,name,due_date,outcome,resolved_on,cost,currency",
      "a,'=Car,2026-03-01,renewed,2026-02-20,950,CAD",
      "a,'=Car,2027-03-01,,,,",
      "b,Gym,2026-05-01,cancelled,2026-05-02,,",
    ]);
  });

  it("writes an items file that imports again", () => {
    const result = parseImport(new TextEncoder().encode(itemsCsv(data)), { existing: new Set(), sets: { short: [], long: [], documents: [] } });
    if ("error" in result) throw new Error(result.error);
    expect(result.rows[0]).toMatchObject({
      item: { p_name: "=Car", p_cost: 980.5, p_due_date: "2027-03-01", p_recurrence_unit: "year", p_recurrence_interval: 1, p_auto_renew: true, p_terms: { notice_days: 30, contract_end: "2028-03-01", free_trial: true } },
    });
    expect(result.rows[1]).toMatchObject({ item: { p_name: "Gym", p_cost: null, p_recurrence_unit: null } });
  });
});
