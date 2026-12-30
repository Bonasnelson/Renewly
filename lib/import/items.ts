// Reads a CSV file of items. Each row passes the same checks as the add form; nothing is saved here.
import { type Field, type ItemInput, type ReminderSets, parseItem, suggestedDays, suggestedType, categories } from "@/lib/items/items";
import { isId } from "@/lib/items/store";
import { currencies } from "@/lib/settings/settings";

export const itemColumns = [
  "name", "category", "due_date", "due_type", "cost", "currency",
  "repeat_unit", "repeat_every", "auto_renew", "description", "notes",
  "notice_days", "contract_end", "free_trial",
] as const;
type Column = (typeof itemColumns)[number];

export const maxBytes = 1_000_000;
export const maxRows = 500;

export type FileError = "size" | "encoding" | "quotes" | "columns" | "empty" | "rows";
export type RowError = Field | "currency" | "auto_renew" | "free_trial";
/** `line` is the line of the file the row starts on, as a spreadsheet numbers it. */
export type Row = { line: number; item: ItemInput; duplicate: boolean } | { line: number; errors: RowError[] };

/** Name, category and due date, letter case ignored: what makes two items look the same. */
export const duplicateKey = (name: string, category: string, dueDate: string) =>
  JSON.stringify([name.trim().toLocaleLowerCase("fr-CA"), category, dueDate]);

/** Rows of fields with their first line, or null when a quote is never closed. */
function split(text: string, separator: string) {
  const rows: { line: number; fields: string[] }[] = [];
  let fields: string[] = [];
  let value = "";
  let quoted = false;
  let line = 1;
  let start = 1;
  const endRow = () => {
    fields.push(value);
    if (fields.some((field) => field.trim())) rows.push({ line: start, fields });
    fields = [];
    value = "";
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === "\n") line++;
    if (quoted) {
      if (char !== '"') value += char;
      else if (text[i + 1] === '"') value += text[++i];
      else quoted = false;
    } else if (char === '"' && !value) quoted = true;
    else if (char === separator) {
      fields.push(value);
      value = "";
    } else if (char === "\n") {
      endRow();
      start = line;
    } else if (char !== "\r" || text[i + 1] !== "\n") value += char;
  }
  if (quoted) return null;
  endRow();
  return rows;
}

const yes = ["yes", "true", "1", "oui", "vrai"];
const no = ["", "no", "false", "0", "non", "faux"];

export function parseImport(
  bytes: Uint8Array,
  { existing, sets }: { existing: ReadonlySet<string>; sets: ReminderSets },
): { error: FileError } | { rows: Row[] } {
  if (bytes.length > maxBytes) return { error: "size" };
  let text: string;
  try {
    // The decoder also drops the leading mark a spreadsheet writes.
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "encoding" };
  }
  const header = text.slice(0, text.indexOf("\n") + 1 || text.length);
  const rows = split(text, header.split(";").length > header.split(",").length ? ";" : ",");
  if (!rows) return { error: "quotes" };
  const [first, ...rest] = rows;
  if (!first) return { error: "empty" };
  const names = first.fields.map((field) => field.trim().toLowerCase());
  if (!["name", "category", "due_date"].every((column) => names.includes(column))) return { error: "columns" };
  if (!rest.length) return { error: "empty" };
  if (rest.length > maxRows) return { error: "rows" };

  const seen = new Set(existing);
  return {
    rows: rest.map(({ line, fields }): Row => {
      // The export puts ' before text a spreadsheet would run; take it off again.
      const get = (column: Column) => (fields[names.indexOf(column)] ?? "").replace(/^'(?= *[=+\-@＝＋－＠\t\r\n])/, "");
      const word = (column: Column) => get(column).trim().toLowerCase();
      const form = new FormData();
      for (const column of ["name", "description", "notes", "cost"] as const) form.set(column, get(column));
      form.set("due_date", get("due_date").trim());
      const category = word("category");
      form.set("category", category);
      form.set("due_type", word("due_type") || suggestedType(categories.find((c) => c === category) ?? "other"));
      const currency = get("currency").trim().toUpperCase();
      form.set("currency", currency);
      const unit = word("repeat_unit");
      if (unit || word("repeat_every")) {
        form.set("repeat", "custom");
        form.set("unit", unit);
        form.set("every", word("repeat_every") || "1");
      }
      const auto = word("auto_renew");
      if (yes.includes(auto)) form.set("auto_renew", "on");
      for (const column of ["notice_days", "contract_end"] as const) form.set(column, get(column).trim());
      const trial = word("free_trial");
      if (yes.includes(trial)) form.set("free_trial", "on");

      const { item, errors } = parseItem(form);
      const wrong: RowError[] = [...errors];
      // The form falls back to the user's currency; a file must not change an amount's currency quietly.
      if (currency && !(currencies as readonly string[]).includes(currency)) wrong.push("currency");
      if (!no.includes(auto) && !(yes.includes(auto) && unit)) wrong.push("auto_renew");
      if (!yes.includes(trial) && !no.includes(trial)) wrong.push("free_trial");
      if (!item || wrong.length) return { line, errors: wrong };

      item.p_reminders = suggestedDays(item.p_category, item.p_recurrence_unit, item.p_recurrence_interval, item.p_auto_renew, sets)
        .map((days) => ({ days_before: days }));
      const key = duplicateKey(item.p_name, item.p_category, item.p_due_date);
      const duplicate = seen.has(key);
      seen.add(key);
      return { line, item, duplicate };
    }),
  };
}

/**
 * The rows the user chose to save, as import_items takes them, under the ids the report gave them,
 * so that a second press adds nothing. Null when the choice, sent by the browser, does not fit the file.
 */
export function pickRows(rows: Row[], chosen: unknown): (ItemInput & { p_id: string })[] | null {
  if (!Array.isArray(chosen) || !chosen.length) return null;
  const ready = new Map(rows.flatMap((row) => ("item" in row ? [[row.line, row.item] as const] : [])));
  const ids = new Set<string>();
  const picked: (ItemInput & { p_id: string })[] = [];
  for (const choice of chosen) {
    const { line, id } = (choice ?? {}) as { line?: unknown; id?: unknown };
    const item = ready.get(line as number);
    if (!item || !isId(id) || ids.has(id)) return null;
    ready.delete(line as number);
    ids.add(id);
    picked.push({ p_id: id, ...item });
  }
  return picked;
}
