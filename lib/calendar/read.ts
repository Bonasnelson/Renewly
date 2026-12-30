// Reads a calendar file (RFC 5545) for import. It comes out as the CSV file the item import takes, so
// its entries pass the same checks and get the same report; nothing of the file reaches the screen or
// the database except names, days, descriptions and rhythms, as plain text.
import { maxBytes, maxRows } from "@/lib/import/items";

export type CalendarFileError = "size" | "encoding" | "calendar" | "rows" | "nothingAhead";

const units = { DAILY: "day", WEEKLY: "week", MONTHLY: "month", YEARLY: "year" } as const;
type Unit = (typeof units)[keyof typeof units];

/** The properties of each event, without those of the alarms inside it. */
function events(text: string) {
  const found: Map<string, string>[] = [];
  let event: Map<string, string> | null = null;
  let inner = 0;
  // A line that starts with a space or a tab continues the one before.
  for (const line of text.replace(/\r?\n[ \t]/g, "").split(/\r?\n/)) {
    // NAME;PARAM=value;PARAM="a:b":value
    const [, name, value] = line.match(/^([A-Za-z0-9-]+)(?:;(?:[^;:"]|"[^"]*")*)*:(.*)$/) ?? [];
    if (!name) continue;
    const key = name.toUpperCase();
    if (key === "BEGIN") {
      if (event) inner++;
      else if (value.toUpperCase() === "VEVENT") event = new Map();
    } else if (key === "END" && event) {
      if (inner) inner--;
      else {
        found.push(event);
        event = null;
      }
    } else if (event && !inner && !event.has(key)) event.set(key, value);
  }
  return found;
}

/** One line of plain text. */
const plain = (value = "") =>
  value
    .replace(/\\([\\;,nN])/g, (_, char: string) => (char.toLowerCase() === "n" ? " " : char))
    .replace(/[\p{Cc}\s]+/gu, " ")
    .trim();

/** YYYY-MM-DD, or null. A moment in UTC is the day it is for the user; a local one keeps its day. */
function dayOf(value: string, timeZone: string) {
  const [, year, month, day, time, utc] = value.match(/^(\d{4})(\d\d)(\d\d)(?:T(\d{6})(Z)?)?$/) ?? [];
  if (!year || year < "1900") return null;
  const written = `${year}-${month}-${day}`;
  const moment = new Date(`${written}T${time ? time.replace(/(\d\d)(\d\d)(\d\d)/, "$1:$2:$3") : "00:00:00"}Z`);
  // A day that does not exist rolls over, or does not parse at all.
  if (Number.isNaN(moment.getTime()) || moment.toISOString().slice(0, 10) !== written) return null;
  return utc ? new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(moment) : written;
}

/** `count` rhythms after the start; a month without that day takes its last one. */
function later(start: string, unit: Unit, count: number) {
  const [year, month, day] = start.split("-").map(Number);
  if (unit === "day" || unit === "week") {
    return new Date(Date.UTC(year, month - 1, day + count * (unit === "week" ? 7 : 1))).toISOString().slice(0, 10);
  }
  const months = month - 1 + count * (unit === "year" ? 12 : 1);
  const last = new Date(Date.UTC(year, months + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, months, Math.min(day, last))).toISOString().slice(0, 10);
}

// shortcut: only FREQ, INTERVAL and UNTIL of a rule are read, so "Mondays and Fridays" comes in as
// weekly and COUNT is ignored; read the BY parts if people import such series.
function rhythm(rule: string) {
  const parts = new Map(rule.split(";").map((part) => part.toUpperCase().split("=") as [string, string]));
  const unit = units[parts.get("FREQ") as keyof typeof units];
  const every = Number(parts.get("INTERVAL") ?? 1);
  // A wilder interval would run past the last date there is.
  return unit && Number.isInteger(every) && every > 0 && every <= 1000 ? { unit, every, until: parts.get("UNTIL") } : null;
}

const cell = (value: string) => `"${value.replaceAll('"', '""')}"`;

/**
 * Every entry keeps its own line of the CSV, blank when left out, so a row the user chose stays the
 * same one even if a date has passed since the report. `names[n]` belongs to line n + 2.
 */
export function readCalendar(
  bytes: Uint8Array,
  { today, timeZone }: { today: string; timeZone: string },
): { error: CalendarFileError } | { csv: Uint8Array; names: string[]; past: number } {
  if (bytes.length > maxBytes) return { error: "size" };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "encoding" };
  }
  if (!/^BEGIN:VCALENDAR\s*$/im.test(text)) return { error: "calendar" };
  const found = events(text);
  if (found.length > maxRows) return { error: "rows" };

  const rows: string[] = [];
  const names: string[] = [];
  let past = 0;
  for (const [index, event] of found.entries()) {
    rows[index] = names[index] = "";
    // A changed single date of a series is not a series of its own.
    if (event.has("RECURRENCE-ID") || event.get("STATUS")?.toUpperCase() === "CANCELLED") continue;
    const start = dayOf(event.get("DTSTART") ?? "", timeZone);
    if (!start) continue;
    const repeat = rhythm(event.get("RRULE") ?? "");
    let due = start;
    if (repeat && due < today) {
      // Jumps most of the way, then steps: a daily entry may have started years ago.
      const days = { day: 1, week: 7, month: 31, year: 366 }[repeat.unit] * repeat.every;
      let count = Math.floor((Date.parse(today) - Date.parse(start)) / 86_400_000 / days);
      while ((due = later(start, repeat.unit, count * repeat.every)) < today) count++;
      const until = repeat.until && dayOf(repeat.until, timeZone);
      if (until && due > until) due = start;
    }
    if (due < today) {
      past++;
      continue;
    }
    const name = plain(event.get("SUMMARY"));
    names[index] = name;
    rows[index] = 
      [name, "other", due, "", [...plain(event.get("DESCRIPTION"))].slice(0, 300).join(""), repeat?.unit ?? "", repeat?.every.toString() ?? ""]
        .map(cell)
        .join(",");
  }
  if (!rows.some(Boolean)) return { error: "nothingAhead" };
  const header = "name,category,due_date,due_type,description,repeat_unit,repeat_every";
  return { csv: new TextEncoder().encode([header, ...rows].join("\n")), names, past };
}
