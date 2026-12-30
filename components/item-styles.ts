// The controls of the item screens, on the tokens of DESIGN.md.
const base =
  "inline-flex min-h-11 items-center justify-center rounded-full border-[1.5px] px-5 font-semibold transition-transform duration-160 ease-standard active:scale-[.97] disabled:opacity-60";
export const button = `${base} border-control`;
export const primary = `${base} border-text bg-text text-background`;
export const field = "min-h-11 w-full rounded-md border-[1.5px] border-control bg-surface px-3 aria-invalid:border-warning";
export const tile = "rounded-lg bg-surface p-4 min-[701px]:p-5";
// Chrome focuses the parts inside a date field, so the field itself must show the focus.
export const dateField = `${field} focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent`;
/** Label and value pairs, two to a row. A value too wide for its half takes the row instead of running over. */
export const pairs = "flex flex-wrap gap-3 *:grow *:basis-[calc(50%-0.375rem)]";
