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
