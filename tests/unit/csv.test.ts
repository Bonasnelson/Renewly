import { expect, test } from "vitest";
import { csv } from "@/lib/export/csv";

test("a header row, then one line per row, readable by Excel with accents", () => {
  expect(csv(["name", "cost"], [["Été", 12.5]])).toBe("\uFEFFname,cost\r\nÉté,12.5\r\n");
});

test("an unknown value stays empty, never 0", () => {
  expect(csv(["a", "b", "c"], [[null, undefined, 0]])).toBe("\uFEFFa,b,c\r\n,,0\r\n");
});

test("commas, quotes and line breaks stay inside their cell", () => {
  expect(csv(["a", "b", "c"], [['say "hi"', "x,y", "one\ntwo"]])).toBe(
    '\uFEFFa,b,c\r\n"say ""hi""","x,y","one\ntwo"\r\n',
  );
});

test.each(["=1+1", "+1", "-1", "@SUM(A1)", "\tx", "\rx", "\nx", "＝1", "  =1"])(
  "typed text is never run as a formula: %j",
  (value) => {
    const cell = csv(["a"], [[value]]).slice("\uFEFFa\r\n".length);
    expect(cell.replace(/^"/, "").startsWith("'")).toBe(true);
  },
);

// French Excel splits a line at semicolons, also inside quotes, so a cell can start within a value.
test.each([
  ["Rent;=1+1", "Rent;'=1+1"],
  ['a; "=1', '"a;\' ""=1"'],
  ["x\n- item", '"x\n\'- item"'],
  ["Gas; water", "Gas; water"],
])("no part of %j starts a formula where semicolons split", (value, cell) => {
  expect(csv(["a"], [[value]])).toBe(`\uFEFFa\r\n${cell}\r\n`);
});

test("a number is left as a number, even below zero", () => {
  expect(csv(["a"], [[-3]])).toBe("\uFEFFa\r\n-3\r\n");
});
