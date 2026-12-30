import { expect, test } from "vitest";
import { calendarFile } from "@/lib/calendar/ics";

const stamp = new Date("2026-03-05T14:07:09.500Z");
const entry = { uid: "due-1", date: "2026-12-31", title: "Car insurance", url: "https://app.example/en/items/1" };
const unfold = (file: string) => file.replaceAll("\r\n ", "");

test("an entry is an all-day event that ends the next day", () => {
  expect(calendarFile([entry], stamp)).toBe(
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Renewly//Renewly//EN",
      "BEGIN:VEVENT",
      "UID:due-1@renewly",
      "DTSTAMP:20260305T140709Z",
      "DTSTART;VALUE=DATE:20261231",
      "DTEND;VALUE=DATE:20270101",
      "SUMMARY:Car insurance",
      "URL:https://app.example/en/items/1",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  );
});

test("a name cannot add entries or properties", () => {
  const title = "a\r\nEND:VEVENT\nBEGIN:VEVENT\rX:1; b, c\\d\u0000e";
  const lines = unfold(calendarFile([{ ...entry, title }], stamp)).split("\r\n");
  expect(lines).toContain("SUMMARY:a\\nEND:VEVENT\\nBEGIN:VEVENT\\nX:1\\; b\\, c\\\\de");
  expect(lines.filter((line) => line === "BEGIN:VEVENT")).toHaveLength(1);
});

test("a line break in an address is dropped", () => {
  const file = calendarFile([{ ...entry, url: "https://app.example/\r\nX:1" }], stamp);
  expect(file).toContain("URL:https://app.example/X:1\r\n");
});

test("long lines are folded at 75 bytes without cutting a character", () => {
  const title = "é🚗".repeat(60);
  const file = calendarFile([{ ...entry, title }], stamp);
  for (const line of file.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
  expect(unfold(file)).toContain(`SUMMARY:${title}\r\n`);
});

test("no entries still gives a calendar", () => {
  expect(calendarFile([], stamp)).toBe(
    "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//Renewly//Renewly//EN\r\nEND:VCALENDAR\r\n",
  );
});
