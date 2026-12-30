// Calendar file (RFC 5545) for the private feed and the single-item download.

export type CalendarEntry = {
  uid: string; // stable for the same date of the same item, so calendar apps update instead of adding
  date: string; // YYYY-MM-DD
  title: string;
  url: string;
};

// Line breaks become a written "\n", other control characters are dropped: a name stays one value.
const text = (value: string) =>
  value
    .replace(/[\\;,]/g, "\\$&")
    .replace(/\r\n?|\n/g, "\\n")
    .replace(/\p{Cc}/gu, "");

const day = (date: Date) => date.toISOString().slice(0, 10).replaceAll("-", "");

function nextDay(date: string): string {
  const next = new Date(`${date}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return day(next);
}

// A line holds at most 75 bytes; a continuation starts with a space, which counts.
function fold(line: string): string {
  let folded = "";
  let bytes = 0;
  for (const char of line) {
    const size = Buffer.byteLength(char);
    if (bytes + size > 75) {
      folded += "\r\n ";
      bytes = 1;
    }
    folded += char;
    bytes += size;
  }
  return folded;
}

export function calendarFile(entries: CalendarEntry[], now: Date): string {
  const stamp = `${day(now)}T${now.toISOString().slice(11, 19).replaceAll(":", "")}Z`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Renewly//Renewly//EN",
    ...entries.flatMap((entry) => [
      "BEGIN:VEVENT",
      `UID:${text(entry.uid)}@renewly`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${entry.date.replaceAll("-", "")}`,
      `DTEND;VALUE=DATE:${nextDay(entry.date)}`,
      `SUMMARY:${text(entry.title)}`,
      `URL:${entry.url.replace(/\p{Cc}/gu, "")}`,
      "END:VEVENT",
    ]),
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join("");
}
