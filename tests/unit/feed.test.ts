import { beforeEach, expect, test, vi } from "vitest";
import { GET } from "@/app/feed/[file]/route";
import { itemEntries, toCalendar, type FeedEntry } from "@/lib/calendar/feed";

// The database is the only outside service: this answers read_feed the way the function does.
const database = vi.hoisted(() => ({ secret: "right-secret", failing: false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args: { p_secret: string }) => {
      if (database.failing) return { data: null, error: { code: "XX000" } };
      if (name !== "read_feed" || args.p_secret !== database.secret) return { data: null, error: null };
      return { data: { language: "fr", entries: [due] }, error: null };
    },
  }),
}));

const due: FeedEntry = { id: "o-1", kind: "due", date: "2027-02-01", item_id: "i-1", name: "Passeport" };
const reminder: FeedEntry = { ...due, id: "r-1", kind: "reminder", date: "2027-01-02" };
const now = new Date("2026-12-30T12:00:00Z");

const open = (file: string) =>
  GET(new Request(`https://app.example/feed/${file}`), { params: Promise.resolve({ file }) });

beforeEach(() => {
  database.failing = false;
});

test("due dates and reminders are told apart in the owner's language", () => {
  const french = toCalendar([reminder, due], "fr", "https://app.example", now);
  expect(french).toContain("SUMMARY:Passeport (Rappel)\r\n");
  expect(french).toContain("SUMMARY:Passeport (Échéance)\r\n");
  expect(french).toContain("URL:https://app.example/fr/items/i-1\r\n");

  const english = toCalendar([reminder, due], "en", "https://app.example", now);
  expect(english).toContain("SUMMARY:Passeport (Reminder)\r\n");
  expect(english).toContain("SUMMARY:Passeport (Due date)\r\n");
  expect(english).toContain("URL:https://app.example/en/items/i-1\r\n");
});

test("a date kept before it passes says so", () => {
  const kept: FeedEntry = { ...due, kept: true };
  expect(toCalendar([kept], "en", "https://app.example", now)).toContain("SUMMARY:Passeport (Due date\\, kept)\r\n");
  expect(toCalendar([kept], "fr", "https://app.example", now)).toContain("SUMMARY:Passeport (Échéance\\, gardé)\r\n");
});

test("an entry keeps its identity, so a calendar app updates it instead of adding one", () => {
  const before = toCalendar([due, reminder], "en", "https://app.example", now);
  const after = toCalendar([{ ...due, date: "2027-03-01", name: "Passport" }], "en", "https://app.example", now);
  expect(before).toContain("UID:due-o-1@renewly\r\n");
  expect(before).toContain("UID:reminder-r-1@renewly\r\n");
  expect(after).toContain("UID:due-o-1@renewly\r\n");
});

test("the right address returns a private calendar that search engines skip", async () => {
  const response = await open("right-secret.ics");
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
  expect(response.headers.get("cache-control")).toBe("private, max-age=900");
  expect(response.headers.get("x-robots-tag")).toBe("noindex");
  expect(await response.text()).toContain("SUMMARY:Passeport (Échéance)");
});

test.each(["old-secret.ics", "right-secret", "right-secret.txt", ".ics"])("%s gives 404", async (file) => {
  const response = await open(file);
  expect(response.status).toBe(404);
  expect(await response.text()).toBe("");
});

test("a database failure is not reported as a removed link", async () => {
  database.failing = true;
  expect((await open("right-secret.ics")).status).toBe(503);
});

// Tables that filter their rows as the database would, so a missing filter shows up in the result.
function itemClient(state: string) {
  const id = "00000000-0000-4000-8000-000000000001";
  const tables: Record<string, Record<string, unknown>[]> = {
    item_list: [{ id, name: "Passport", state }],
    occurrences: [
      { id: "o-old", item_id: id, due_date: "2026-02-01", outcome: "completed" },
      { id: "o-1", item_id: id, due_date: "2027-02-01", outcome: null },
    ],
    reminders: [
      { id: "r-sent", occurrence_id: "o-1", remind_on: "2026-11-01", status: "sent" },
      { id: "r-1", occurrence_id: "o-1", remind_on: "2027-01-02", status: "pending" },
      { id: "r-old", occurrence_id: "o-old", remind_on: "2026-01-02", status: "pending" },
    ],
  };
  const from = (table: string) => {
    let rows = tables[table];
    const keep = (column: string, value: unknown) => {
      rows = rows.filter((row) => row[column] === value);
      return query;
    };
    const query = {
      select: () => query,
      eq: keep,
      is: keep,
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (done: (result: { data: unknown; error: null }) => void) => done({ data: rows, error: null }),
    };
    return query;
  };
  return { id, client: { from, rpc: async () => ({ error: null }) } as unknown as Parameters<typeof itemEntries>[0] };
}

test("an item's file holds its open due date and the reminders still to come", async () => {
  const { id, client } = itemClient("active");
  expect(await itemEntries(client, id)).toEqual([
    { id: "o-1", kind: "due", date: "2027-02-01", item_id: id, name: "Passport" },
    { id: "r-1", kind: "reminder", date: "2027-01-02", item_id: id, name: "Passport" },
  ]);
});

test("an ended item, another user's item and a made-up id have no file", async () => {
  const ended = itemClient("ended");
  expect(await itemEntries(ended.client, ended.id)).toBeNull();
  const active = itemClient("active");
  // Row rules hide another user's item, which reads as no row.
  expect(await itemEntries(active.client, "00000000-0000-4000-8000-000000000002")).toBeNull();
  expect(await itemEntries(active.client, "not-an-id")).toBeNull();
});
