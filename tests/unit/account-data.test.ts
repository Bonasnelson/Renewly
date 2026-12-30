import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";

// A new table with an account's data must be in the export and leave with the account. The database
// tests check the rows themselves; these two notice a table they were never told about.

const sql = readdirSync("supabase/migrations")
  .sort()
  .map((file) => readFileSync(`supabase/migrations/${file}`, "utf8"))
  .join("\n");
const tables = [...sql.matchAll(/^create table (\w+\.\w+) \(([\s\S]*?)^\);/gm)].map(([, name, body]) => ({ name, body }));

// Not about one account: the job's and the app's own logs.
const noAccount = ["public.job_runs", "public.app_errors"];

test("the export reads every table that holds an account's data", () => {
  // The address is in the export from the sign-in itself. The rest is internal: what still has to be
  // pushed, the record of deleted accounts and the count of recent changes.
  const internal = ["public.allowed_emails", "public.push_deliveries", "public.deletions", "private.changes"];
  const latest = sql.split(/^create (?:or replace )?function public\.export_data\(\)/m).at(-1)!.split("$$")[1];
  const read = new Set([...latest.matchAll(/from (public\.\w+)/g)].map((match) => match[1]));

  expect([...read].sort()).toEqual(
    tables.map((table) => table.name).filter((name) => !noAccount.includes(name) && !internal.includes(name)).sort(),
  );
});

test("every table that holds an account's data empties when the account is deleted", () => {
  // delete_account() removes the address itself, and the record of the deletion must stay.
  const kept = ["public.allowed_emails", "public.deletions"];
  const stays = tables
    .filter((table) => !noAccount.includes(table.name) && !kept.includes(table.name))
    .filter((table) => !table.body.includes("on delete cascade"))
    .map((table) => table.name);

  expect(tables.length).toBeGreaterThan(20);
  expect(stays).toEqual([]);
});
