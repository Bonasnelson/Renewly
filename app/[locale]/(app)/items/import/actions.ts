"use server";

import { revalidatePath } from "next/cache";
import { redirect, unstable_rethrow } from "next/navigation";
import { hasLocale } from "next-intl";
import { todayIn } from "@/lib/items/items";
import { routing } from "@/i18n/routing";
import { readCalendar, type CalendarFileError } from "@/lib/calendar/read";
import { duplicateKey, maxBytes, parseImport, pickRows, type FileError, type Row, type RowError } from "@/lib/import/items";
import { problemOf, readProfile } from "@/lib/items/store";
import { createClient } from "@/lib/supabase/server";

export type ImportProblem = FileError | CalendarFileError | "activeLimit" | "totalLimit" | "rate" | "failed";

export type Report = {
  ready: { line: number; id: string }[];
  duplicates: { line: number; id: string; name: string; dueDate: string }[];
  /** `name` comes with a calendar file, where a line number means nothing to the user. */
  refused: { line: number; errors: RowError[]; name?: string }[];
  /** For a calendar file: the entries left out because their date has passed. */
  past?: number;
};

async function signedIn(locale: string) {
  const client = await createClient();
  const user = client && (await client.auth.getUser()).data.user;
  // Arguments come from the browser.
  if (!client || !user) redirect(`/${hasLocale(routing.locales, locale) ? locale : routing.defaultLocale}`);
  return client;
}

type Client = Awaited<ReturnType<typeof signedIn>>;

/** What the user already has, to point out rows that look like it. */
async function existingKeys(client: Client) {
  const keys = new Set<string>();
  // The API answers at most 1000 rows at a time; an account holds at most 2000 items.
  for (let from = 0; from < 2000; from += 1000) {
    const { data, error } = await client.from("item_list").select("name, category, due_date").order("id").range(from, from + 999);
    if (error) throw error;
    for (const row of data) keys.add(duplicateKey(row.name, row.category, row.due_date));
    if (data.length < 1000) break;
  }
  return keys;
}

/** The file is read here each time and never kept. */
async function readRows(
  client: Client,
  data: FormData,
): Promise<{ error: ImportProblem } | { rows: Row[]; calendar?: { names: string[]; past: number } }> {
  const file = data.get("file");
  if (!(file instanceof File)) return { error: "failed" as const };
  // Before the bytes are read.
  if (file.size > maxBytes) return { error: "size" as const };
  const [profile, existing] = await Promise.all([readProfile(client), existingKeys(client)]);
  let bytes: Uint8Array = new Uint8Array(await file.arrayBuffer());
  let calendar: { names: string[]; past: number } | undefined;
  if (file.name.toLowerCase().endsWith(".ics")) {
    const read = readCalendar(bytes, { today: todayIn(profile.timezone), timeZone: profile.timezone });
    if ("error" in read) return read;
    bytes = read.csv;
    calendar = read;
  }
  const result = parseImport(bytes, { existing, sets: profile.sets });
  return "error" in result ? result : { rows: result.rows, calendar };
}

/** Saves nothing: says what a save would do. */
export async function checkImport(locale: string, data: FormData): Promise<Report | { error: ImportProblem }> {
  const client = await signedIn(locale);
  try {
    const result = await readRows(client, data);
    if ("error" in result) return result;
    const report: Report = { ready: [], duplicates: [], refused: [], past: result.calendar?.past };
    for (const row of result.rows) {
      if (!("item" in row)) report.refused.push({ ...row, name: result.calendar?.names[row.line - 2] });
      else if (row.duplicate) {
        report.duplicates.push({ line: row.line, id: crypto.randomUUID(), name: row.item.p_name, dueDate: row.item.p_due_date });
      } else report.ready.push({ line: row.line, id: crypto.randomUUID() });
    }
    return report;
  } catch (error) {
    unstable_rethrow(error);
    return { error: "failed" };
  }
}

/** Saves all the chosen rows or none. `saved` is 0 when they were already there. */
export async function saveImport(locale: string, data: FormData): Promise<{ saved: number } | { error: ImportProblem }> {
  const client = await signedIn(locale);
  try {
    const result = await readRows(client, data);
    if ("error" in result) return result;
    const rows = pickRows(result.rows, JSON.parse(String(data.get("chosen"))));
    if (!rows) return { error: "failed" };
    const { data: saved, error } = await client.rpc("import_items", { p_items: rows });
    if (error) {
      const problem = problemOf(error);
      return { error: problem === "activeLimit" || problem === "totalLimit" || problem === "rate" ? problem : "failed" };
    }
    revalidatePath("/[locale]/items", "layout");
    return { saved: saved as number };
  } catch (error) {
    unstable_rethrow(error);
    return { error: "failed" };
  }
}
