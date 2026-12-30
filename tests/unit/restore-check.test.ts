import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";

// Left out on purpose; scripts/restore-check.sh says why.
const leftOut = ["public.push_devices", "public.push_deliveries", "public.feed_links", "public.app_errors", "public.job_runs"];

test("the restore check counts every table that holds an account's data", () => {
  const made = readdirSync("supabase/migrations").flatMap((file) =>
    [...readFileSync(`supabase/migrations/${file}`, "utf8").matchAll(/^create table (\w+\.\w+)/gm)].map((match) => match[1]),
  );
  const script = readFileSync("scripts/restore-check.sh", "utf8");
  const byUser = script.match(/^by_user="([^"]*)"/m)?.[1].split(/\s+/) ?? [];

  // The list of allowed addresses has no user id, so it is counted by itself.
  expect(script).toContain("from public.allowed_emails");
  expect(byUser.filter((table) => table !== "auth.identities").sort()).toEqual(
    made.filter((table) => table !== "public.allowed_emails" && !leftOut.includes(table)).sort(),
  );
});
