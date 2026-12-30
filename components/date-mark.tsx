import type { PlanEntry } from "@/lib/calendar/entries";

/** DESIGN.md: a due date is a solid bar, a reminder a round mark, an expected date an outlined bar. */
export function Mark({ kind }: { kind: PlanEntry["kind"] }) {
  const shape = {
    due: "h-3.5 w-1 rounded-mark bg-text",
    reminder: "size-2.5 rounded-full bg-accent",
    expected: "h-3.5 w-1.5 rounded-mark border border-accent",
    // A fixed date like a due date, so the same bar: the words written beside it tell them apart.
    contract_end: "h-3.5 w-1 rounded-mark bg-text",
  }[kind];
  return <span aria-hidden className={`inline-block shrink-0 ${shape}`} />;
}
