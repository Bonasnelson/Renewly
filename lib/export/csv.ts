// CSV for the data export: opens in a spreadsheet, and typed text is never run as a formula.

export type CsvValue = string | number | null | undefined;

// A spreadsheet treats these first characters as a formula, also after spaces and in full width.
const FORMULA = /^(?: *[=+\-@＝＋－＠]|[\t\r\n])/;
// French Excel also splits at semicolons, whatever the quotes say, and a line break then ends the row.
const INNER = /[;\r\n](?=[ "]*[=+\-@＝＋－＠])/g;

function cell(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return String(value);
  const safe = (FORMULA.test(value) ? `'${value}` : value).replace(INNER, "$&'");
  return /[",\r\n]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe;
}

export function csv(header: string[], rows: CsvValue[][]): string {
  // The leading mark tells Excel the file is UTF-8, so French accents survive.
  return "\uFEFF" + [header, ...rows].map((row) => `${row.map(cell).join(",")}\r\n`).join("");
}
