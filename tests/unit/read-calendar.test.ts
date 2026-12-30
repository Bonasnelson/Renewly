import { describe, expect, it } from "vitest";
import { readCalendar } from "@/lib/calendar/read";
import { parseImport } from "@/lib/import/items";
import type { ReminderSets } from "@/lib/items/items";

const when = { today: "2027-03-10", timeZone: "America/Toronto" };
const sets: ReminderSets = { documents: [180], long: [30], short: [3] };

const bytes = (...events: string[][]) =>
  new TextEncoder().encode(
    ["BEGIN:VCALENDAR", "VERSION:2.0", ...events.flatMap((lines) => ["BEGIN:VEVENT", ...lines, "END:VEVENT"]), "END:VCALENDAR", ""].join("\r\n"),
  );

/** The items the file would add, through the same checks as a CSV file. */
function items(...events: string[][]) {
  const read = readCalendar(bytes(...events), when);
  if ("error" in read) throw new Error(read.error);
  const report = parseImport(read.csv, { existing: new Set(), sets });
  if ("error" in report) throw new Error(report.error);
  return report.rows.map((row) => ("item" in row ? row.item : row.errors));
}

describe("readCalendar", () => {
  it("takes the name, the day and the description, with the escapes and folded lines undone", () => {
    expect(
      items(["SUMMARY:Lease\\, ren", " ewal; flat", "DTSTART;VALUE=DATE:20270501", 'DESCRIPTION:Call "Ann"\\nthen sign']),
    ).toEqual([expect.objectContaining({ p_name: "Lease, renewal; flat", p_due_date: "2027-05-01", p_category: "other", p_description: 'Call "Ann" then sign', p_recurrence_unit: null })]);
  });

  it("gives a moment in UTC the day it falls on for the user, and keeps a local one as written", () => {
    expect(items(["SUMMARY:A", "DTSTART:20270501T020000Z"], ["SUMMARY:B", "DTSTART;TZID=Europe/Paris:20270501T000500"])).toEqual([
      expect.objectContaining({ p_due_date: "2027-04-30" }),
      expect.objectContaining({ p_due_date: "2027-05-01" }),
    ]);
  });

  it("takes a repeating entry at its next date ahead", () => {
    expect(
      items(
        ["SUMMARY:Rent", "DTSTART;VALUE=DATE:20260131", "RRULE:FREQ=MONTHLY"],
        ["SUMMARY:Bins", "DTSTART;VALUE=DATE:20270301", "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=MO"],
        ["SUMMARY:Dues", "DTSTART;VALUE=DATE:20240229", "RRULE:FREQ=YEARLY"],
      ),
    ).toEqual([
      expect.objectContaining({ p_due_date: "2027-03-31", p_recurrence_unit: "month", p_recurrence_interval: 1 }),
      expect.objectContaining({ p_due_date: "2027-03-15", p_recurrence_unit: "week", p_recurrence_interval: 2 }),
      expect.objectContaining({ p_due_date: "2028-02-29", p_recurrence_unit: "year" }),
    ]);
  });

  it("leaves out what is past, cancelled or a changed single date of a series", () => {
    const read = readCalendar(
      bytes(
        ["SUMMARY:Old", "DTSTART;VALUE=DATE:20270309"],
        ["SUMMARY:Ended series", "DTSTART;VALUE=DATE:20260101", "RRULE:FREQ=WEEKLY;UNTIL=20270101"],
        ["SUMMARY:Off", "DTSTART;VALUE=DATE:20270401", "STATUS:CANCELLED"],
        ["SUMMARY:Moved", "DTSTART;VALUE=DATE:20270401", "RECURRENCE-ID;VALUE=DATE:20270325"],
        ["SUMMARY:Today", "DTSTART;VALUE=DATE:20270310"],
      ),
      when,
    );
    expect(read).toMatchObject({ names: ["", "", "", "", "Today"], past: 2 });
  });

  it("keeps each entry on its own line, even once the one before it has passed", () => {
    const file = bytes(["SUMMARY:A", "DTSTART;VALUE=DATE:20270310"], ["SUMMARY:B", "DTSTART;VALUE=DATE:20270401"]);
    for (const today of ["2027-03-10", "2027-03-11"]) {
      const read = readCalendar(file, { ...when, today });
      if ("error" in read) throw new Error(read.error);
      const report = parseImport(read.csv, { existing: new Set(), sets });
      if ("error" in report) throw new Error(report.error);
      expect(report.rows.at(-1)).toMatchObject({ line: 3, item: { p_name: "B" } });
    }
  });

  it("adds only plain text from a hostile file", () => {
    const read = readCalendar(
      bytes([
        'SUMMARY:=cmd|"/c calc"!A1,x,personal_documents,2030-01-01',
        "DTSTART;VALUE=DATE:20270501",
        "DESCRIPTION:<script>alert(1)</script>\u0007\\n\"\",",
        'X-ALT-DESC;FMTTYPE="text/html":<img src=x onerror=alert(1)>',
        "URL:javascript:alert(1)",
        "BEGIN:VALARM",
        "SUMMARY:from the alarm",
        "DESCRIPTION:from the alarm",
        "END:VALARM",
      ]),
      when,
    );
    if ("error" in read) throw new Error(read.error);
    const report = parseImport(read.csv, { existing: new Set(), sets });
    if ("error" in report) throw new Error(report.error);
    expect(report.rows).toHaveLength(1);
    expect(report.rows[0]).toMatchObject({
      item: { p_name: '=cmd|"/c calc"!A1,x,personal_documents,2030-01-01', p_category: "other", p_due_date: "2027-05-01", p_description: '<script>alert(1)</script> "",', p_notes: "", p_cost: null },
    });
  });

  it("cuts a long description, and reports a name that is too long", () => {
    expect(items(["SUMMARY:A", "DTSTART;VALUE=DATE:20270501", `DESCRIPTION:${"é".repeat(400)}`])).toEqual([expect.objectContaining({ p_description: "é".repeat(300) })]);
    expect(items([`SUMMARY:${"x".repeat(121)}`, "DTSTART;VALUE=DATE:20270501"])).toEqual([["name"]]);
  });

  it("is not broken by dates or rhythms no calendar holds", () => {
    const read = readCalendar(
      bytes(
        ["SUMMARY:Far apart", "DTSTART;VALUE=DATE:20200101", "RRULE:FREQ=YEARLY;INTERVAL=999999999999"],
        ["SUMMARY:Year zero", "DTSTART;VALUE=DATE:00000101", "RRULE:FREQ=DAILY"],
        ["SUMMARY:No such day", "DTSTART;VALUE=DATE:20270231"],
        ["SUMMARY:No such time", "DTSTART:20270501T996099Z"],
        ["SUMMARY:Fine", "DTSTART;VALUE=DATE:19000101", "RRULE:FREQ=DAILY"],
      ),
      when,
    );
    expect(read).toMatchObject({ names: ["", "", "", "", "Fine"], past: 1 });
  });

  it("refuses what it cannot take, and says why", () => {
    const one = ["SUMMARY:A", "DTSTART;VALUE=DATE:20270501"];
    expect(readCalendar(new Uint8Array(1_000_001), when)).toEqual({ error: "size" });
    expect(readCalendar(new Uint8Array([0xff, 0xfe]), when)).toEqual({ error: "encoding" });
    expect(readCalendar(new TextEncoder().encode("name,category\nA,other"), when)).toEqual({ error: "calendar" });
    expect(readCalendar(bytes(...Array(501).fill(one)), when)).toEqual({ error: "rows" });
    expect(readCalendar(bytes(["SUMMARY:A", "DTSTART;VALUE=DATE:20200101"]), when)).toEqual({ error: "nothingAhead" });
    expect(readCalendar(bytes(["SUMMARY:No date"]), when)).toEqual({ error: "nothingAhead" });
  });
});
