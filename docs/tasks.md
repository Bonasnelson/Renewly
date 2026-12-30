# Tasks: phase 1, sign-in and foundations
Spec (approved 2026-12-29): `docs/specs/2026-12-29-phase-1-foundations.md`. Screens: `docs/design/renewly-1.0.html`, "Phase 1" in the prototype bar. Look: `DESIGN.md`. Rules: `docs/architecture/technical-architecture.md`.
Done when: the acceptance criteria of the phase specs pass. Tasks 10 to 14 are phase 2 (`docs/specs/2026-12-29-phase-2-items.md`). The owner asked on 2026-12-29 to continue through all features, asking only before a push.

## Board
| ID | Title | Owner | Files (only these) | Done when | Status |
|---|---|---|---|---|---|
| 1 | Project base: Next.js, TypeScript, Tailwind with `DESIGN.md` tokens, self-hosted font, `/en` and `/fr`, one message file per screen, Vitest | coder-1 | `package.json`, config files, `proxy.ts`, `app/[locale]/layout.tsx`, `messages/`, `tests/unit/`, `.env.example` | `npm run lint`, `npx tsc --noEmit`, `npm test` (fails if a text is missing in one language), `npm run build` pass | done |
| 2 | Setup guide: Google Cloud, two Supabase projects (email, phone and anonymous sign-up off), Vercel in Montreal | coder-2 | `docs/setup.md` | Every name in `.env.example` explained; no real value | done |
| 3 | Step A: sign-in on the live address (Google button with a one-time value, popup and full page tried) and the privacy page | coder-1 | `app/[locale]/page.tsx`, `app/[locale]/privacy/`, `app/auth/`, `lib/supabase/`, their message files, `package.json` | Owner signs in on phone and computer; a forged or reused token is refused. If Google refuses the address, stop | review: live sign-in works (owner, 2026-12-29), unlisted address refused; still to try on a phone and in full-page mode |
| 4 | Database: `profiles`, `allowed_emails`, `save_profile`, sign-up hook, profile trigger, row rules, rights | coder-2 | `supabase/` | Database tests: two users separated, rights list as expected, unlisted address refused whatever its capitals, bad timezone refused | review: accepted on reading, tests not run |
| 5 | App shell: menu (Items, Settings), themes, empty Items page, manifest, icons, service worker that stores nothing, security headers | coder-1 | `app/[locale]/(app)/`, `app/manifest.ts`, app icon files, `public/`, `next.config.ts`, `components/` (new files), `app/[locale]/layout.tsx` and `app/globals.css` if needed, `common.json` and `items.json`, `tests/unit/` | Build passes; installs with name and icon; fits 390 and 1440 px, both themes | review: accepted (checks and screens rerun by the lead); phone install and real Google click under the new headers still to try |
| 6 | Guard: private pages, return address, sign-in messages, no caching of signed-in pages | coder-1 | `proxy.ts`, `app/[locale]/page.tsx`, `app/auth/`, `lib/auth/`, `lib/supabase/`, `components/google-sign-in.tsx`, `sign-in.json`, `tests/unit/` | Tests: outside return address ignored; signed out goes to sign-in and back; each message of the prototype shows; first sign-in (`profiles.saved_at` empty) calls `save_profile` with the browser language and timezone | review: accepted (build and whole app run with a fake Supabase); real sign-in and way back still to try live |
| 7 | Settings and sign out | coder-2 | `app/[locale]/(app)/settings/`, `app/[locale]/(app)/layout.tsx`, `lib/settings/`, `components/` (new files), `settings.json`, `tests/unit/` | Saved on one device, seen on another; failed save keeps input; after sign out, Back shows no private page | review: accepted (same run); save seen on a second device still to try live |
| 8 | End-to-end and accessibility tests | coder-1 | `tests/e2e/`, `playwright.config.ts`, `package.json` | Spec criteria covered in the temporary database; automatic accessibility check passes; both widths and themes | review: accepted, 24 passed against a stand-in; not yet run in CI or a real database |
| 9 | Automatic checks and release gate, sign-up check script, one rollback tried | coder-1 | `.github/workflows/`, `scripts/`, `supabase/config.toml`, `supabase/seed.sql` | A deliberately failing check blocks the release; email sign-up is refused in both projects | review: accepted on reading, 7 script tests, 95 unit tests, lint and types pass; the workflow, config and seed have not run (needs a push); gate, rollback and sign-up check need the owner (`docs/setup.md` 7) |
| 10 | Phase 2 database: items, occurrences, reminder rules, history, functions, repeat dates | coder-2 | `supabase/migrations/`, `supabase/tests/` | pgTAP: month ends, leap years, two users separated, limits | review: accepted on reading after one fix by the lead (old self-renewing dates); **the SQL and its tests have never run** |
| 11 | Items: list, search, filters, add and edit, delete, archive | coder-1 | `app/[locale]/(app)/items/`, `lib/items/`, `components/`, `items.json`, `tests/` | Spec "Items" criterion; both languages, themes, widths | done: screens by coder-1, checks by the lead: 129 unit and 26 end-to-end tests (stand-in database), lint, types, build; not tried against a real database |
| 12 | Item panel: renew, cancel, no action, undo, correct, history | coder-1 | as 11 | Spec "Outcomes" and "Dates" criteria | done: end-to-end run by coder-1 (stand-in database); types, lint and 166 unit tests rechecked by the lead; "Keep it" gap moved to 31 |
| 13 | Settings: currency, reminder time, default reminders | lead | `app/[locale]/(app)/settings/`, `lib/settings/`, `settings.json`, `tests/unit/` | Saved and used by the add form | done: 105 unit and 24 end-to-end tests (stand-in database), lint, types, build; use by the add form comes with task 11; screen not yet looked at by eye |
| 14 | Backup and restore scripts | lead | `scripts/`, `.github/workflows/checks.yml`, `docs/setup.md` | Made-up data restored into an empty project | scripts written, 10 checks pass with stand-ins for the database; a real dump and restore are tried on the next push; nightly job and keys need the owner (`docs/setup.md` 8) |
| 15 | Phase 3 database: notifications, devices, delivery job, snooze, move | coder-2 | `supabase/` | Job run twice, late, during a change; two users separated | done: accepted on reading after one fix by the lead (reminder lost when a self-renewing item moves on); **the SQL and its tests have never run** |
| 16 | Send push and health check | lead | `supabase/functions/`, `app/api/health/` | Allow list and retries tested; spec phase 3 | done: unit tests for the sender pass (allow list, retries), lint, types and build pass; `/api/health` answers `down` until the migration is run; the function itself has never run on Supabase |
| 17 | Notification centre, badge, snooze and move | coder-1 | `app/[locale]/(app)/notifications/`, `app/[locale]/(app)/items/`, `components/`, `notifications.json`, `items.json` | Spec phase 3 "Centre" and "Snooze" | done: end-to-end 32 run by coder-1; types, lint and 177 unit tests rechecked by the lead |
| 18 | Push setup, devices in Settings, service worker | coder-1 | `public/sw.js`, `lib/push/`, `app/[locale]/(app)/settings/`, `settings.json` | Spec phase 3 "Push" | in progress |
| 19 | Phase 4 calendar file text, for the feed and the single-item download | lead | `lib/calendar/`, `tests/unit/ics.test.ts` | Names cannot add entries or properties; lines folded by bytes | done: 5 tests, lint and types pass; no calendar app tried yet |
| 20 | Phase 6 CSV writer for the data export | lead | `lib/export/`, `tests/unit/csv.test.ts` | Typed text is never run as a formula; unknown values stay empty | done: 13 tests, lint and types pass; no spreadsheet tried yet |
| 21 | Phase 6 landing page for signed-out visitors (moved early while 11 waits for 10) | coder-1 | `app/[locale]/page.tsx`, `components/` (new files), `sign-in.json`, `tests/unit/` | Says what Renewly does, keeps the Google sign-in; both languages, themes, widths | done: end-to-end run by coder-1; types, lint and unit tests rechecked by the lead |
| 22 | Phase 4 database: feed link, feed read, calendar read with expected dates | lead | `supabase/`, `scripts/`, `docs/setup.md` | Secret replaced and removed, two users separated; spec phase 4 | done: written with 13 database tests; **the SQL and its tests have never run** |
| 23 | Phase 4 feed address and single-item calendar file | coder-2 | `app/feed/`, `app/[locale]/(app)/items/[id]/calendar.ics/`, `lib/calendar/`, `tests/unit/` | Wrong or old secret gives 404; entries built from `read_feed`; titles in the owner's language | done: 10 tests; the signed-in download is unit tested only |
| 24 | Phase 4 calendar page: month, week, agenda, drag and date picker | lead | `app/[locale]/(app)/calendar/`, `lib/calendar/`, `calendar.json` | Spec phase 4 criteria | done; a moved reminder does not slide (no animation) |
| 25 | Phase 5 database: dashboard figures, analytics groups, share handled on time | coder-2 | `supabase/` | PRD 10 and 11; two users separated | done: accepted on reading; **the SQL and its tests have never run** |
| 26 | Phase 6 database: export, account deletion, sign out everywhere, onboarding fields, `deletions` | coder-2 | `supabase/`, `scripts/`, `docs/setup.md` | No row of a deleted user is left; a restore deletes them again | done: accepted on reading; **the SQL, pgTAP tests and restore check have never run** |
| 27 | Phase 5 pages: dashboard and analytics, dashboard first after sign-in | coder-2 | `app/[locale]/(app)/dashboard/`, `app/[locale]/(app)/analytics/`, `lib/`, `components/` (new files), `dashboard.json`, `analytics.json`, `tests/` | Spec phase 5 criteria | in progress |
| 28 | Calendar feed link in Settings: make, copy, replace, remove; single-item download on the item page | coder-1 | `app/[locale]/(app)/settings/`, `app/[locale]/(app)/items/`, `components/`, `settings.json` | The link is shown once; spec phase 4 | queued after 18 and 23 |
| 29 | Phase 6 screens: onboarding, export, account deletion, sign out everywhere, privacy page | coder-1 | `app/[locale]/(app)/onboarding/`, `app/[locale]/(app)/settings/`, `app/[locale]/privacy/`, `lib/export/`, `tests/` | Spec phase 6 criteria; the privacy page says the host's request logs record the calendar feed address; it does not promise that the sign-in service's own logs forget the address (not checked) | queued after 28 and 26 |
| 30 | Release 1.1 specification | lead | `docs/specs/2026-12-30-release-1.1.md` | A spec per package A to F | done |
| 31 | A date kept early stays in the calendar, feed and amounts due until it passes, marked "kept" (PRD 85-86; self-renewing items only) | coder-2 | `supabase/` (new migration), `lib/calendar/`, calendar page, `calendar.json`, `tests/` | Kept before the date: still listed and counted; the day after: gone; an ordinary early renewal is not marked | done: accepted on reading; 177 unit tests, types and lint run by coder-2; **the SQL and its tests have never run**; the stand-in case follows |
| 32 | 1.1 pure calculations: CSV import reader, forecast totals | lead | `lib/import/`, `lib/forecast/`, `tests/unit/` | Hand-written cases pass | done: 10 tests, lint and types pass |
| 33 | 1.1 database for packages A, C, D, E | coder-2 | `supabase/` (new migrations), `supabase/functions/` | Spec criteria A, C, D, E; two users separated | queued after 27 |
| 34 | 1.1 screens: notice period, trials, states, templates, offline (A, E templates, F) | coder-1 | `app/[locale]/(app)/items/`, `app/[locale]/(app)/settings/`, `components/`, `public/sw.js`, `lib/`, `tests/` | Spec criteria A, E, F | queued after 29 and 33 |
| 35 | 1.1 screens: forecast, import, bulk changes, day view (B, C, D, E) | coder-2 | dashboard, `app/[locale]/(app)/items/import/`, list selection, calendar page, `tests/` | Spec criteria B, C, D; reuse `lib/import` and `lib/forecast` | queued after 33 and 34 (both touch the items list) |
| 36 | Release 2.0 specification | lead | `docs/specs/2026-12-30-release-2.0.md` | A spec per package; documents wait for their own design | done |
| 37 | 2.0 packages A to F: database | coder-2 | `supabase/` | Spec criteria; two users separated | queued after 35 |
| 38 | 2.0 packages A to F: screens | coder-1 | `app/`, `components/`, `messages/`, `lib/`, `tests/` | Spec criteria | queued after 34 and 37 |
| 39 | 2.0 documents: privacy and security design | lead | `docs/architecture/` | Covers the points in spec G; reviewed by the owner before code | queued |
| 40 | Shell to `DESIGN.md`: sidebar; phone bar with Add in the middle; Notifications and Settings top right with icons; Dashboard and Analytics entries | lead | `components/app-menu.tsx`, `app/[locale]/(app)/layout.tsx` | Both widths, both languages, 44px targets, unread badge kept | not started; coders keep off these two files |

## Order
1 and 2 run together. Then 3 (needs both, the accounts and the privacy contact). Then 4 and 5 together. Then 6 and 7 together. Then 8, then 9. Change approved by the owner on 2026-12-29: the code of task 4 is written while task 3 runs, before the live sign-in test.

## Rules for coders
Coder 1 and coder 2 both work in this folder. The lead gives out the tasks, checks the work and updates this board.
- One task, only its files. Commit your own finished work locally, by path (`git commit -m "..." -- <files>`); never push or merge (owner, 2026-12-30).
- `package.json` and this board belong to the lead. Do not run `next dev`. Before an end-to-end run or a build, check that nothing listens on port 3126: the sessions share `.next`.
- Shared files (`messages/screens.ts`, `common.json`, `app-menu.tsx`, `return-path.ts`, the test stand-in and helpers, `seed.sql`, `rights.test.sql`): read again just before editing, keep the change small, commit soon.
- No package outside the stack of the architecture document (with Vitest, pgTAP and `@axe-core/playwright`). Pin exact current versions, checked with `npm view`.
- Test first for logic. Made-up data only; no real address, key or contact in any file.
- Report in 10 lines at most: status, files changed, check run and result, open issues. After one failed attempt at a blocker, stop and report.

## Needed from the owner
- Add-form test: skipped by the owner on 2026-12-29 (decision 13).
- Before task 3: Google Cloud, Supabase and Vercel accounts; privacy title and public address.
- Before task 4: Docker Desktop, to run database tests here. Without it they run only on GitHub, and each run needs your yes to push.

## To prove on the live test
- The full-page button works with the one-time value.
- The sign-up hook also runs for a Google token sign-up: try an unlisted account.
- Google picture address: remove it if Supabase allows (privacy assessment row 11); until then the privacy page must not say it is not stored.

## Likely surprises
- Sign-in page left open for long: fresh one-time value and a retry message (task 3, 6).
- Sign-in or Save pressed twice: one result (task 6, 7).
- Unknown browser timezone: `America/Toronto` (task 4).
- Listed address typed with capitals: accepted (task 4).
- Address removed from the list after the account exists: it can still sign in; the guide says how to remove the account (task 2).
