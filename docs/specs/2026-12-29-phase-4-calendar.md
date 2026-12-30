# Phase 4: calendar
Status: approved 2026-12-29 (the owner asked to continue through all features). Requirements: `docs/requirements/PRD.md` features 8 and 9 and "Main acceptance test". Structure: `docs/architecture/technical-architecture.md` "Data model", "Sign-in and permissions" and "Pages and interfaces".

Goal: the owner drags a reminder to another day and gets it on that day, and sees their due dates in their own calendar.

Non-goals: two-way sync, Google or Outlook connections, day view, bulk rescheduling.

## Approach
FullCalendar standard for month, week and agenda. Dragging and the date picker both call `move_reminder` from phase 3, so there is one rule for moving. Expected dates come from the database repeat-date function; the app calculates none. The feed reads through one visitor function that takes the secret, hashes it inside and returns only names, dates and item addresses.

## Files and interfaces
- Table `feed_links`; functions `create_feed_link`, `remove_feed_link`, `read_feed`, and a calendar range read that includes expected dates.
- Pages: `/calendar`; `/feed/[file]`; `/items/[id]/calendar.ics`; calendar link in Settings; message files `calendar.json`.

## Rules that must hold
- Due dates cannot be dragged. A failed save puts the reminder back and says so.
- Due dates, reminders and expected dates differ by more than colour. Expected dates reach 24 months and cannot be moved.
- The feed holds no costs or notes and no expected dates. The secret is shown once, stored only as a hash, never written to our logs; a replaced link stops at the next request.
- Calendar file text is escaped, so an item name cannot add entries or properties.

## Risks
| Risk | Guard |
|---|---|
| Dragging fails on touch or keyboard | The date picker does the same job; both tested |
| Calendar apps refresh slowly | Settings say so; the feed does not replace reminders |
| Feed link leaks | Revocable, minimal content, not indexed |

## Acceptance criteria
- [ ] The main acceptance test passes by dragging, by date picker and with a failed save.
- [ ] Month, week, agenda, "Today", category filter and "+2 more" work; a phone opens on agenda.
- [ ] Create, replace and switch off the feed link; it works in Google, Apple and Outlook calendars; a single item downloads as a file.
- [ ] Separation: the feed returns only its owner's data; a wrong or old secret returns nothing.
- [ ] Both languages, both themes, 390 and 1440 px, keyboard use, automatic accessibility check.

## Needed from the owner
- Adding the feed to Google, Apple and Outlook calendars once.
