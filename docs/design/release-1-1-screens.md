# Release 1.1 screens: forecast, import, bulk changes, day view

Spec: `docs/specs/2026-12-30-release-1.1.md`, packages B to E. Look and tokens: `DESIGN.md`. No new components or tokens; each screen is built from what 1.0 has.

## Forecast (B), on the dashboard
- Amounts due in 30 days, 90 days, 6 months and 12 months, in one currency at a time, with a total per month.
- Month bars count one-time costs too, so they agree with the four amounts.
- Overdue and paused items are left out. Items with no cost are left out and their number is written under the amounts.

## Import (C), its own page under Items
- Opened from the items list. Template download, then "Check the file", then a report, then "Save".
- Report: rows ready, rows refused with line and reason, possible duplicates unticked. Nothing is saved before "Save".
- File errors (size, encoding, columns, 500 rows) name what to do next. A second press adds nothing.

## Bulk changes (D), in the items list
- On the list page only, not in the narrow list beside an open item. Changing the filter or the page clears the ticks.
- A tick box per row and "select all shown", at most 100. A bar says how many are selected.
- Actions: change category, set reminders (typed or a named set), move due dates by N days, archive, delete.
- Delete and archive ask first and name the number. All or nothing; a refusal says that nothing changed.
- On a phone the bar stays above the bottom menu, and tick boxes keep a 44 px target.
- After a refusal the ticks stay, so the change can be tried again. Offline, nothing can be sent.

## Day view (E), in the calendar
- A third choice beside month and week or list, showing one day. Empty days say "Nothing in this period."
- Contract end dates appear in every view, told apart by their written name and listed in the legend.

## States and checks
- Every screen: loading, empty, error and success, in English and French, keyboard reachable.
- Checked in the browser at phone width: day view and bulk changes. At desktop width: bulk changes. Not yet looked at: day view at desktop width.

## Reports and account activity (release 2.0, package F)

- Reports at /analytics/reports, reached from Analytics: report, year and a second year to compare; totals per currency, then the rows behind them, each a link to its item. Printing is the page without the menu and the form, so "save as PDF" needs no other code.
- Account activity at /settings/activity, reached from Settings: action, device name, time in the profile's time zone; the last 200.

## Savings and comparison (release 2.0, package B)

- At /analytics/savings, reached from Analytics. Four parts: what if (keep, stop or pay differently per item; yearly total per currency before and after), two plans side by side, possible overlap, and the cancel-by planner.
- Nothing is saved: a reload puts every choice back. Items without a cost or billing cycle are counted as left out, never as zero.
