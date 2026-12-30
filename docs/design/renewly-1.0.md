# Design: Renewly 1.0

Cycle: full. Status: structure, flows and rules approved 2026-12-29; look chosen (Passport); prototype approved at Gate 4.
Audit: new product, nothing to reuse.
References: `docs/design-research.md`. Look and tokens: `DESIGN.md`. Prototype: `docs/design/renewly-1.0.html`.
Problem and task: a person sees what needs a decision, decides, and trusts the next reminder. The main risk is an app that lists dates without leading to an action.

## Structure
- Public: landing and sign-in on one page, privacy policy
- First visit: onboarding (language, timezone, default reminder time, first item)
- Navigation: Dashboard, Items, Calendar, Analytics. Notifications and Settings sit apart. Left sidebar on desktop, bottom bar on phone.
- Items: list with a side panel for details, add or edit form. An item keeps its own address (`/items/[id]`), so links from reminders and calendars open it.
- Dashboard order: what needs a decision now, what comes next, then costs and distribution.

## Flows
1. **Add an item:** Add -> name, category, due date -> suggested reminders already ticked -> save -> item shows its next reminder. Invalid date or cost: message beside the field, nothing lost. A past due date is allowed after a warning.
2. **Act on a reminder:** notification or calendar entry -> item -> its main action, Snooze, or More (table in PRD, "Actions by type").
   - Renewed, Paid, Replaced, Keep it: the next due date is suggested, with an optional new cost; the user confirms.
   - Cancelled: the item ends, pending reminders stop, history stays.
   - No action needed: the dialog says which date is skipped, how many reminders stop and when the item returns.
   - Mistake: Undo for 10 seconds, then "Correct this" in the history.
3. **Move a reminder:** drag, or open it and pick a date and time -> saved -> confirmation with Undo. Failed save: it returns to the old date with a message. Past the due date: refused for self-renewing items, warning first for others. Repeating reminder: this one or all future ones.
4. **Subscribe from a calendar:** Settings -> create private link -> copy it now, it is shown once -> add to Google, Outlook or Apple -> can be replaced or switched off at any time.
5. **Leave:** Settings -> export -> delete account -> type to confirm -> everything is removed.
6. **Turn on push:** offer after the first reminder, the line on the dashboard, or Settings -> what will happen -> browser question -> test message -> "It arrived" -> device listed. iPhone: home screen steps first. Blocked: where to allow it. Not arrived: what to check, try again.

## Rules
All date, reminder and state rules are in `docs/requirements/PRD.md`, so that they exist once.

## Look
Passport, chosen 2026-12-29 over Countdown (large numbers of days left) and Year wall (dark grid of the year), because it alone shows each due date and its reminders together.

## States
| Screen | Loading | Empty | Error | Busy |
|---|---|---|---|---|
| Dashboard | Tiles in place, grey lines | One step: add your first item | "Your dates could not be loaded" and Try again | First 4 decisions, then "See all" |
| Items | Grey rows | No items: add the first. No match: clear filters | Same | Pages of 50 |
| Calendar | Grid without entries | "Nothing this month" | Same | 3 entries a day, then "+2 more" |
| Analytics | Tiles in place | "Not enough history yet", never 0% | Same | Six largest costs |
| Notifications | Grey rows | "Reminders appear here on the day you chose" | Same | Pages of 50 |
| Item panel | Title first | No reminder left: choose a date | "This item no longer exists" | |
| Any save | Button disabled, "Saving" | | "No connection. Nothing was saved." with Try again; changed elsewhere: "This item changed. Look again before saving" | |

## In the prototype, and later
Clickable now: dashboard, items, add and edit form (also in French), item panel, calendar month and agenda, Analytics, push setup, notifications, part of Settings. Phase 1 screens (sign-in with its errors, privacy, empty Items, its Settings) are under "Phase 1" in the prototype bar. Designed in their own phase, with the same cycle: full Settings (1 to 3), week view (4), onboarding and account deletion (6).

## Wireframe: dashboard
```
Desktop                                          Phone
+--------+-----------------+------------------+  +------------------+
| Logo   | Needs a decision| Next 90 days     |  | Hello, bell      |
| Dash   | item  [act][act]| due and reminder |  | Needs a decision |
| Items  | item  [act][act]| marks by day     |  |  item [act][act] |
| Calend.| item  [act][act]|                  |  | Next 90 days     |
| Analyt.+-----------+-----+------+-----------+  | Coming up        |
|        | Coming up | Cost by    | Figures   |  | Figures          |
| Bell   | list      | month      | on time % |  | Cost by month    |
| Setting|           |            | activity  |  +------------------+
| + Add  |           |            |           |  | nav  nav (+) nav |
+--------+-----------+------------+-----------+  +------------------+
```
Tile size follows importance. Choosing an item opens its side panel on desktop and its page on phone. The cost tile takes 7 of 12 columns so that each month shows its amount; on phones its months become rows.

## Motion
Charts and main figures draw once per page. A moved reminder slides to its new day and slides back if the save fails. Panel and dialogs take 260 ms. With reduced motion everything appears in place.
