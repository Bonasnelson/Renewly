# Phase 2: items and history
Status: approved 2026-12-29 (the owner asked to continue through all features). Requirements: `docs/requirements/PRD.md` "Item fields", "Item states", "Actions by type", features 3, 4, 5 (rules only) and 12. Structure: `docs/architecture/technical-architecture.md` "Data model" and "Backup, monitoring, upkeep".

Goal: the owner enters real renewals, records what happened to each, and can get the data back from a backup.

Non-goals: sending reminders, snooze, moving a reminder, notifications, push (phase 3); calendar and feed (4); dashboard and analytics (5); onboarding, export, account deletion (6).

## Approach
Two steps. **A**, the database: tables, rules and the functions below, with tests, written first. **B**, the screens, built against those functions. Screens read tables and change data only through the functions, so the rules hold even when the database address is called directly.

One database function calculates every repeat date. The app never calculates one itself: it asks for the suggested next date and shows it for confirmation.

## Files and interfaces
- Tables: `items`, `occurrences`, `reminder_rules`, `reminders`, `item_events`; new columns in `profiles` (currency, reminder time, three default reminder sets).
- Functions for signed-in users: `add_item`, `edit_item`, `delete_item`, `renew_item`, `cancel_item`, `skip_item` (no action needed), `change_due_date`, `correct_last_action`, `archive_item`, `restore_item`, `suggest_next_date`. Each takes the user from the session and, when it changes an item, the version the user saw.
- Pages: `/items` (list, search, filters in the address, sort, pages of rows), add and edit form, item panel with actions and history, Settings with currency, reminder time and default reminders. Screens as in `docs/design/renewly-1.0.html`; message files `items.json` and `settings.json` in both languages.
- Backup: scripts in `scripts/`; the nightly job and the encrypted files live in a separate private repository that the owner creates.

## Rules that must hold
- Month ends: an item due on the 31st falls on the last day of shorter months and returns to the 31st. A 29 February date repeats on 28 February in other years and returns to the 29th.
- "Today" is the day in the user's timezone, never the server's.
- A self-renewing item moves to its next date the day after the due date and is never overdue. Phase 2 has no jobs, so this happens when the item is next read; phase 3 moves it into the delivery job.
- Empty cost means unknown, never 0.
- Limits: 500 active items, 2,000 items, 10 pending reminders per item, 300 changes an hour.
- Reminder rules are stored and copied into each new due date as pending reminders, so phase 3 only has to send them.

## Risks
| Risk | Guard |
|---|---|
| Wrong date at a month end or leap year | One function, with table tests over every case above |
| Two devices change the same item | Version check: the second change is refused and the list reloads |
| Double press creates two items | The browser makes the item id |
| One user reaches another's item | Combined keys on child rows, row rules, two-user tests |
| Backup cannot be restored | Restore test is part of this phase; real data only after it passes |

## Assumptions (mine, please correct)
- `/items` stays the first page after sign-in until phase 5.
- Search and sort run in the database, 50 rows a page.
- The add form is used without the 3 to 5 person test (decision 13).

## Acceptance criteria
- [ ] **Items:** add with name, category, due date and type; edit, delete with a confirmation naming the item, archive, restore, search and filter. A missing or invalid field keeps what was typed. A double press creates one item. The 501st active item is refused with an explanation.
- [ ] **Outcomes:** renew, cancel and no action needed follow "Actions by type". Undo and "Correct this" bring back the last closed date with its cost and future reminders. History lists every change, newest first.
- [ ] **Dates:** all recurrence cases, month ends and leap years pass their tests; a changed due date rebuilds "days before" reminders.
- [ ] **Separation:** user B cannot read or change user A's items through pages or direct calls; the real list of rights equals the expected one.
- [ ] **Restore:** a backup of made-up data is restored into an empty project and the items are correct. Real data is entered only after this passes.
- [ ] **Screens:** both languages, both themes, 390 and 1440 px, keyboard use, automatic accessibility check.

## Needed from the owner
- A private GitHub repository for backups.
- An encryption key pair, with the private half kept offline in two places. Losing it makes the backups useless.
- Docker Desktop, or approval of pushes, so database tests can run.
