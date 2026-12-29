# Renewly 1.0 requirements

Status: working draft, completed and approved at Gate 4. It keeps the detailed requirements of the source plans. Scope by release: `docs/planning/implementation-roadmap.md`. Flows and date rules: `docs/design/renewly-1.0.md`.

## Roles
One role: a signed-in user, who sees and changes only their own data. No admin screen in 1.0.

## Item
| Field | Required | Notes |
|---|---|---|
| Name | Yes | |
| Category | Yes | Subscriptions, Insurance, Warranties, Personal documents, Vehicle documents, Memberships, Other |
| Due date | Yes | A date without a time |
| Due date type | Yes | Expiration, renewal or billing |
| Description, notes | No | Notes carry a hint not to enter identity numbers |
| Cost, currency | No | Cost cannot be negative; currency defaults to the user's (CAD at first) |
| Recurrence | No | Monthly, annual or custom interval |
| Automatic renewal | No | |

Actions: create, edit, delete with confirmation, archive, renew, cancel, dismiss, change due date, manage reminders, view history. Status (upcoming, due soon, overdue) is calculated, never stored; archived is separate.

## Reminders and notifications
- Suggested: 30, 14, 7 and 1 day before, plus a custom date and a time. All can be changed. A notice also appears on the due date and once overdue.
- The time is read in the user's timezone, `America/Toronto` at first, including daylight-saving changes.
- Each reminder is delivered once, even when the job is retried. Failures are logged and retried safely.
- Channels: notification centre, browser push when the user allows it, calendar feed. Refusing push never blocks the app.
- Only pending reminders can be moved.

## Dashboard
- KPIs: active items, due soon, overdue, pending reminders, yearly recurring cost.
- Upcoming list: name, category, due date, days left, cost, status, quick actions.
- Charts: due within 7, 30, 60, 90 days and beyond; items by category. Recent activity.
- Quick actions: add item, open calendar, view overdue items.
- Every figure comes from stored records and updates right after a successful change.

## Analytics
Items by category, deadlines by month, status, recurring cost, share handled on time. Filters: last 30 days, next 90 days, next 12 months, category, due date type. One-time costs never count as recurring.

## Main acceptance test
1. Create a subscription renewing on February 20 with a reminder on February 10.
2. In the calendar, drag the reminder to February 15.
3. After a reload, the reminder is on February 15 and the renewal date is still February 20.
4. Nothing is delivered for February 10; exactly one notification is delivered for February 15.

## Other required tests
- **Calendar:** failed save restores the old date; Undo works; warning when moved past the due date; the same result with the date picker and with the keyboard.
- **Dates:** timezone boundaries, daylight-saving changes, month ends, leap day.
- **Delivery:** right time, no duplicates, retry, catch-up after an outage, two changes at once.
- **Security:** a user cannot read or change another user's data, both allowed and denied access tested; a revoked feed link stops working.
- **Forms:** missing fields, invalid dates and costs.
- **Figures:** dashboard and analytics match the stored records.
- **Interface:** phone, tablet and desktop; keyboard; both themes; both languages.

## Still to write at Gate 4
User stories with acceptance criteria per feature, numbers for speed, delay and availability, and who does the acceptance test.
