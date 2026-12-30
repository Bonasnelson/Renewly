# Renewly 1.0 architecture

Status: approved at Gate 4, 2026-12-29. Why this stack: decision 7 and `docs/discovery/research.md`. Exact versions are pinned in phase 1 after checking their release notes.

## Overview
```
Browser / installed app
  | pages, forms                     ^ push message
  v                                  |
Next.js on Vercel (Montreal)         Browser push services
  | the user's own session           ^
  v                                  |
Supabase (Canada): sign-in, Postgres, job every 5 minutes -> send-push function

Separate private repository: nightly encrypted backup, health check
```

| Part | Does | Does not |
|---|---|---|
| Next.js | Pages, forms, first input check, calendar feed, both languages | Hold a key that bypasses user separation |
| Postgres | Stores data, keeps users apart, enforces rules and limits, creates notifications | Send anything itself |
| `send-push` function | Sends waiting push messages, records the result | Decide who is reminded |
| Service worker | Makes the app installable, shows push messages, opens the item | Store data offline (1.1) |

**Libraries:** TypeScript, Tailwind, shadcn/ui, FullCalendar standard, Zod, date-fns, next-intl for the two languages, a web push library, Playwright. React Hook Form and Recharts only if a form or chart proves to need them.

**Left out:** separate API server, queue, cache, monitoring service, workspace tables. Later, workspaces can be added by giving each user a personal workspace and moving `user_id` to it.

## Data model
Tables holding a user's data have `user_id` and are readable only by that user. `job_runs`, `app_errors`, `allowed_emails` and `deletions` belong to nobody and are closed to users.

| Table | Main columns | Notes |
|---|---|---|
| `profiles` | language, timezone, currency, reminder time, theme, three default reminder sets, push offer declined at, onboarded at | One per user |
| `items` | name, category, due type, description, notes, cost, currency, recurrence unit and interval, anchor day, automatic renewal, ended at, archived at, version | Cost is an exact decimal, never a float; empty means unknown. The id is made by the browser, so a repeated request cannot create a second item |
| `occurrences` | item, due date, outcome, decided by the user, resolved at, resolved on, cost and currency at the time | One open per active item, by a unique index. Outcome: renewed, cancelled, no action. "Resolved on" is the user's local day, used by the main measure |
| `reminder_rules` | item, days before, time | Copied into each new occurrence |
| `reminders` | occurrence, source, rule (optional), date, time, send at, sent at, status | Source: rule, chosen, snooze. Status: pending, sent, skipped, stopped |
| `notifications` | item, occurrence, reminder, kind, created at, read at, unique key | Kind: reminder, due today, overdue. Key: the reminder's id, or occurrence + kind + due date, so a second copy is impossible and a changed date gets its own notices |
| `push_devices` | address, keys, name, show item names, last success | At most 10 per user; one address belongs to one user |
| `push_deliveries` | notification, device, attempts, next try, status | Unique per notification and device |
| `feed_links` | hash of the secret, created at | At most one per user; the secret itself is shown once and never stored |
| `item_events` | item, type, state before, details, at | The history; written by the database, read-only for users. "State before" lets the last action be corrected |
| `job_runs`, `app_errors` | time, result; page, error type, version | No personal data |
| `allowed_emails` | address | Who may create an account before launch; emptied at launch |
| `deletions` | random user id, at | Accounts to remove again after a restore |

**Kept for:** notifications 12 months; push deliveries, job runs and errors 30 days; items, occurrences and history until the user deletes them; deletions 60 days.

**Rules in the database**
- A child row must belong to the same user as its parent, by a combined key, so nobody can attach data to another user's item.
- Lengths, allowed values, recurrence limits and cost of 0 or more are checked here, because the public database address can be called without our pages.
- Limits per user: 500 active items, 2,000 items in all, 10 pending reminders per item (snoozes apart), 10 devices, 300 changes an hour.
- Repeat dates are calculated by one database function, used by renewals, expected dates and yearly cost. The anchor day keeps "the 31st" through shorter months and changes only when the user picks another day.
- The share handled on time and every total come from database functions shared by the dashboard, Analytics and the owner's own measure. Lists are read in pages, because the database interface returns a limited number of rows.
- `send at` is calculated from the date, the time and the user's timezone, and again when any of them changes.

**Who may do what**
- Signed-in users can only read tables. Every change goes through a listed function that takes the user from the session, never from the request.
- Functions, all or nothing: add, edit, renew, cancel, no action, snooze, move a reminder, change the due date, correct the last action, archive, restore, delete an item; save the profile; mark notifications read; add and remove a device; create and remove the feed link; sign out everywhere; export; delete the account. Those that change an item refuse if its version changed since the user saw it.
- Visitors can call only three: read a feed by its secret, health (answers "ok" or "late"), and report an error (type, page and version only, with a length and hourly limit).
- The right to call a function is removed by default and granted by name. Jobs live in a private schema. Functions fix their search path.
- A test compares the real list of rights with the expected one, so a forgotten grant fails the build.

## Reminder delivery
Every 5 minutes one job does this, in this order:
1. **Self-renewing items** whose due date has passed undecided move to their next occurrence, on the day after at the user's reminder time.
2. **Reminders** whose time has come are picked, if the occurrence is open and the item is neither ended nor archived. They are locked, so two runs cannot take the same one.
3. **Due-date and day-after notices** are added at the user's reminder time, except where the PRD leaves them out.
4. In one transaction it creates the notification, marks the reminder sent and queues one delivery per device. Several late ones for an occurrence are merged into the most current.
5. If deliveries are waiting, it calls `send-push`. Failures are retried with growing delays; an address reported as gone is deleted.
6. Before sending, the function checks again that the occurrence is still open. Test messages take the same path without an occurrence.

The notification centre is exact: once only. Push can never be guaranteed exactly once by any provider; every retry carries the same tag, so a device replaces the message instead of showing two.

**Push addresses** come from the browser and could point anywhere. Only HTTPS addresses of the known push services (Google, Apple, Mozilla, Microsoft) are accepted, checked when saved and again when sent. Redirects are not followed and each send has a short time limit.

## Sign-in and permissions
- Google's own button gives the server a signed token, which Supabase verifies. A one-time value and a cross-site check protect it. Phase 1 tries the popup and the full-page version, then keeps the one that works on every device, including the installed iPhone app.
- Only the basic Google profile is requested. The picture is not used or copied. The session is in secure cookies.
- Every page and action checks the session on the server; the database checks again on every row.
- **No bypass key on Vercel.** The feed reads through one database function that takes the secret, hashes it inside, and returns only names, dates and item addresses. Taking the hash itself would let a leaked hash work as a secret. Account deletion uses a function that can delete only the caller.
- **Google only.** Supabase also offers email sign-up. All other methods are switched off in production, and the health check tries an email sign-up and alerts if it is accepted.
- **Closed until launch.** A database hook refuses new accounts whose address is not in `allowed_emails`. Supabase lists this hook for the free plan; confirmed in phase 1. Otherwise new sign-ups stay switched off between invitations.
- **Sign out** removes this device's push address. "Sign out everywhere" removes them all. An address that signs in as someone else moves to that user.
- Google accepts exact site addresses only, so previews use one fixed address.
- The `send-push` function holds the push keys and is callable only with its own secret.

## Pages and interfaces
| Address | Access |
|---|---|
| `/en`, `/fr`, and the privacy policy in both | Public |
| `/onboarding`, `/dashboard`, `/items`, `/items/[id]`, `/calendar`, `/analytics`, `/notifications`, `/settings` | Signed in |
| `/auth/google` | Receives the Google token |
| `/feed/[file]` | Whoever holds the secret; the file name is the secret plus `.ics`. Not indexed. Never written to our logs, but Vercel's own logs keep requested addresses for one hour |
| `/items/[id]/calendar.ics`, `/settings/export` | Signed in, own data |
| `/api/health` | Public; answers only "ok" or "late" |

There is no public API in 1.0. Forms use server actions.

## Security
- Strict content policy, no third-party script except Google's sign-in, no tracking.
- Text is shown as text, never as HTML. Exported cells that start like a formula are neutralized.
- Feed secrets are long and random. Responses may be cached for 15 minutes by the calendar app only, so replacing a link works at once.
- Limits: Supabase's own on sign-in, the per-user limits above, and Vercel's built-in protection.
- **Filling the free database:** Supabase blocks requests when both projects together pass 500 MB. The health check alerts at 300 MB. New sign-ups stop by themselves at 350 MB or 1,000 accounts, both starting values; existing users continue.
- Secrets live in Vercel, Supabase and GitHub settings. `.env.example` lists names only.
- Automatic alerts for vulnerable packages.

## Environments and releases
| | Database | Site |
|---|---|---|
| Local work | Test project (Supabase) | Own computer |
| Every change, on GitHub Actions | Fresh database in a container | Built there |
| Preview | Test project | Vercel preview |
| Production | Production project, Canada | Vercel, Montreal |

Two Supabase projects use up the free plan's allowance. Tests sign in with made-up users, because Google cannot be automated.

- **Checks on every change:** types, lint, unit, database and end-to-end tests, build. A red check blocks the release.
- **Database changes** are numbered migration files, tried on the test project, applied to production only with the owner's yes and after a fresh backup.
- **Rollback:** the site returns to the previous version in Vercel. Database changes only add; a removal waits one release, so the previous site version keeps working.

## Backup, monitoring, upkeep
- **Backup:** nightly from a separate private repository, through Supabase's session pooler because GitHub cannot reach the direct address. Encrypted with a key whose private half only the owner holds, offline, in two places. Kept 30 days, never committed to Git. Losing that key makes the backups useless.
- **What it contains:** structure, functions and rights, all tables, the sign-in tables, and the job schedule. Secrets are not in it: the restore procedure lists their names and where to set them again.
- **Access:** a dedicated login that can only read, if the free plan allows it for the sign-in tables; tried in phase 2. The privacy assessment names GitHub as holding this login.
- **Second copy:** once a month the owner downloads the newest backup to their own computer, so losing the GitHub account does not lose everything.
- **Restore, in this order:** structure; sign-in tables; data; jobs still off; remove again every account in `deletions`; remove all calendar links and push devices; mark reminders whose time has passed as skipped; set the secrets; sign in and look at real items; jobs on; tell users what was lost.
- `deletions` is copied out by the 6-hourly check, so a restore can miss at most 6 hours of deletions.
- **Tested** at the end of phase 2, before launch and every three months. Loss: at most 24 hours, or 48 if one night failed.
- **Health:** a check every 6 hours from the private repository calls `/api/health` and confirms the last backup, the database size and that email sign-up is refused. A failure makes GitHub email the owner, at no cost.
- **Logs:** each job run and error is one structured record with a time, a type and a result, without personal data.
- **Errors:** saved in `app_errors` without names, notes or addresses.
- **Success measure:** the function used by Analytics gives the share handled on time across users, without looking at anyone's items.
- **Who maintains it:** the owner. Weekly: usage, errors, sign-ups. Monthly: package updates. Every three months: restore test and free-plan terms.
- **Cost:** $0 within the free plans. Going past them pauses the service rather than billing.

## Still unproven
| Point | Settled in |
|---|---|
| Google accepts the free address; sign-in works in the installed iPhone app | Phase 1, first task |
| Database tests on GitHub Actions; Montreal on Vercel's free plan | Phase 1 |
| Scheduled jobs on the free database plan, and whether they prevent pausing | Phase 3 |
| The hook that limits new accounts, on the free plan | Phase 1 |
| A read-only login that can back up the sign-in tables | Phase 2 |
| Push on a real iPhone | Phase 3 |
| GitHub's free allowance covers nightly backups and health checks | Phase 2 |
