# Phase 3: reminders
Status: approved 2026-12-29 (the owner asked to continue through all features). Requirements: `docs/requirements/PRD.md` features 5, 6 and 7, "Quality targets" and "Tests". Structure: `docs/architecture/technical-architecture.md` "Data model", "Reminder delivery", "Sign-in and permissions" and "Backup, monitoring, upkeep".

Goal: the owner gets a reminder on their phone, once, on the day they chose.

Non-goals: dragging reminders, calendar and feed (phase 4); dashboard and analytics (5); onboarding, export, account deletion, sign out everywhere (6); email.

## Approach
Three steps, each tested before the next. **A**, the database: tables, functions and the delivery job, tests first. **B**, sending: the `send-push` function and the health address. **C**, the screens.

The job lives in a private schema and runs every 5 minutes, in the order given in "Reminder delivery". It does its database work in one transaction, so a run that fails leaves nothing half sent.

Checked on 2026-12-29, nothing run yet:
- **Schedule:** Supabase documents calling a function on a schedule with `pg_cron` and `pg_net` ([guide](https://supabase.com/docs/guides/functions/schedule-functions)). No official page found that states which plans allow it: confirm in the test project before step A. `pg_net` does not return the response to the job, so `send-push` records each result itself.
- **Push library:** `web-push` 4.0.0 (MPL-2.0, released 2026-11-06), used only to build the request (`generateRequestDetails`); our own `fetch` sends it, with no redirects and a time limit. It relies on Node cryptography, so step B starts by sending one message from the function. If that fails, use `@negrel/webpush` 0.5.0.

## Files and interfaces
- Tables: `notifications`, `push_devices`, `push_deliveries`, `job_runs`, `app_errors`; new column in `profiles` for "push offer declined at".
- Functions for signed-in users: `snooze_reminder`, `move_reminder`, `mark_notification_read`, `mark_all_notifications_read`, `add_push_device`, `remove_push_device`, a test message, and recording that the push offer was declined.
- Functions for visitors: `health` (answers "ok" or "late") and `report_error` (type, page and version only, with limits).
- `send-push`: callable only with its own secret; holds the push keys.
- Pages: `/notifications` with unread badge; snooze and move in the item panel; push offer and setup steps; devices in Settings; `/api/health`; the service worker shows the message and opens the item.
- The backup restore removes all push devices and marks passed reminders as skipped.

## Rules that must hold
- One notification for each due reminder, even when the job runs twice. A unique key makes a second copy impossible.
- Handled, ended, archived or deleted before the time: nothing is sent. `send-push` checks again before sending.
- One notice on the due date and one the day after if nothing was recorded, with the exceptions in PRD 6.
- After an outage: self-renewing items move on first, then each open occurrence gets only its most current notice.
- Push addresses: HTTPS addresses of the Google, Apple, Mozilla and Microsoft push services only, checked when saved and again when sent. No redirects followed, short time limit, at most 10 devices.
- A push message never shows cost or notes, and shows the item name only if the user chose that for the device.
- A failed send is retried up to 5 times over 6 hours; a dead device is removed. Sign out removes that device.
- Logs and `app_errors` hold no names, notes or addresses.

## Risks
| Risk | Guard |
|---|---|
| A reminder is lost or repeated | Locked rows, one transaction, unique key; tests run the job twice, late and during a change |
| Scheduled jobs are not available on the free plan | Checked before building; if not, the owner decides on another timer |
| Push address used to reach another server | Allow list, no redirects, time limit |
| Push keys leak | Held only as function secrets, never in the repository |
| Job too slow as data grows | Test with 5,000 reminders |

## Acceptance criteria
- [ ] **Delivery:** 99% of reminders appear in the notification centre within 10 minutes; running the job twice or late creates no second entry.
- [ ] **Notices:** due-date, day-after and self-renewing cases behave as in PRD 6, including after an outage and after a changed due date.
- [ ] **Snooze and move:** as in PRD 5; the due date never changes; a reminder past a self-renewing item's due date is refused with the reason.
- [ ] **Centre:** unread badge, opening marks read, "mark all as read", each entry opens its item.
- [ ] **Push:** setup, test message, blocked and not-installed cases work on a real iPhone and Android phone.
- [ ] **Separation:** user B cannot read or change user A's notifications or devices; the list of rights equals the expected one.
- [ ] **Screens:** both languages, both themes, 390 and 1440 px, keyboard use, automatic accessibility check.

## Needed from the owner
- Push keys and the function's secret, set in both Supabase projects (commands will be given; never sent in chat).
- The scheduled job switched on in each project.
- An iPhone and an Android phone for the push test.
