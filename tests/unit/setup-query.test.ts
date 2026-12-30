import { readFileSync, readdirSync } from "node:fs";
import { expect, test } from "vitest";

// The owner decides what to run from this query, so a file it does not list is a file never run.
test("the setup guide's query lists every migration file", () => {
  const listed = [...readFileSync("docs/setup.md", "utf8").matchAll(/^ +\('(\d{14}_\w+)', /gm)].map(
    (match) => `${match[1]}.sql`,
  );

  expect(listed).toEqual(readdirSync("supabase/migrations").sort());
});
