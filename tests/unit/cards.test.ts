import { readdirSync, readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { cards, shownCards } from "@/lib/dashboard/cards";

test("nothing saved means every card in the usual order", () => {
  expect(shownCards(null)).toEqual([...cards]);
  expect(cards).toHaveLength(9);
});

test("the saved order is kept, with unknown and repeated names dropped", () => {
  expect(shownCards(["activity", "gone", "decide", "activity"])).toEqual(["activity", "decide"]);
});

test("hiding every card stays hidden", () => {
  expect(shownCards([])).toEqual([]);
});

test("the database accepts every card name", () => {
  // The last migration that sets the check is the one in force.
  const pattern = readdirSync("supabase/migrations")
    .sort()
    .flatMap((file) => [
      ...readFileSync(`supabase/migrations/${file}`, "utf8").matchAll(/dashboard_cards, ',', '\?'\) ~ '([^']+)'/g),
    ])
    .at(-1)![1];
  expect(cards.join(",")).toMatch(new RegExp(pattern));
});
