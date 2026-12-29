# Design: Renewly 1.0

Cycle: full. Status: structure, flows and rules approved 2026-12-29; look still to design.
Audit: new product, nothing to reuse.
Problem and task: a person sees what needs a decision, decides, and trusts the next reminder. The main risk is an app that lists dates without leading to an action.

## Structure
- Public: landing and sign-in on one page, privacy policy
- First visit: onboarding (language, timezone, default reminder time, first item)
- Navigation: Dashboard, Items, Calendar, Analytics. Notifications and Settings sit apart. Left sidebar on desktop, bottom bar on phone.
- Items: list with a side panel for details, add or edit form. An item keeps its own address (`/items/[id]`), so links from reminders and calendars open it.
- Dashboard order: what needs a decision now, what comes next, then costs and distribution.

## Flows
1. **Add an item:** Add -> name, category, due date -> suggested reminders already ticked -> save -> item shows its next reminder. Invalid date or cost: message beside the field, nothing lost. A past due date is allowed after a warning.
2. **Act on a reminder:** notification or calendar entry -> item -> renewed, cancelled, snooze or dismiss.
   - Renewed: the next due date is suggested from the recurrence; the user confirms.
   - Cancelled or dismissed: pending reminders stop, history stays.
3. **Move a reminder:** drag, or open it and pick a date -> saved -> confirmation with Undo. Failed save: it returns to the old date with a message. Past the due date: warning first. Repeating reminder: this one or all future ones.
4. **Subscribe from a calendar:** Settings -> create private link -> add to Google, Outlook or Apple -> can be replaced or switched off at any time.
5. **Leave:** Settings -> export -> delete account -> type to confirm -> everything is removed.

## Rules
- **Due soon** depends on the rhythm: 30 days for annual and one-time dates, 7 days for monthly ones. With 30 days for all, every monthly subscription would always be "due soon".
- **Automatic renewal:** after the due date the item moves to its next occurrence and is recorded as "renewed automatically", not overdue.
- **Month ends:** an item due on the 31st falls on the last day of shorter months, then returns to the 31st.
- **Money:** totals are shown per currency; nothing is converted in 1.0. One-time costs are left out of recurring totals.
- **Reminder already in the past** when an item is added: it is skipped, and the form says so.

## Look, agreed so far
Modern, confident and clear. New identity, light and dark themes. Phone for quick actions, desktop for the calendar and overview, equal care for both. Three directions to choose from before Gate 4.

## States
Loading, empty, error, offline and success for each screen. The empty dashboard leads to the first item instead of showing zeros.

References, wireframe, motion and prototype: before Gate 4.
