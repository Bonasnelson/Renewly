# Acceptance audit: V1 and V2

Written 2026-12-30. What proves each criterion in `docs/specs/` and each feature in the roadmap.

- **Test:** an automated test. `unit` is `tests/unit/`, `e2e` is `tests/e2e/`, `db` is `supabase/tests/database/`. The `db`, restore and function checks run only in GitHub.
- **Code:** built, but no test would fail if it broke.
- **Live:** only a person on the live site can check it.
- **Open:** not built, not finished, or not proven.

This lists which test covers what. It does not record a new run: the latest GitHub run is the evidence that they pass.

## Open before V1 and V2 can be called finished
- **Attached files (2.0 G):** built and tested against the stand-in; never run against real storage.
- **Unpushed commits:** the newest `db` tests have not run anywhere yet.
- **Speed:** within 2.5 s against the stand-in (see "Speed measured"); not yet measured on the live site.
- **Live checks:** every "Live" line below is still to be done by the owner.
- **Held or never built:** see the section of that name.

## Phase 1: sign-in and settings
- Google sign-in on real devices: Live.
- Unlisted address sees "not open yet": Test, unit `sign-in`, db `signup_hook`.
- Closed, refused and offline sign-in can be retried: Test, e2e `sign-in`.
- Forged token refused; outside return address ignored: Test, e2e `sign-in`, unit `return-path`.
- Two users are separated; visitors read no table: Test, db `rights`, `profiles`.
- Email, phone and anonymous sign-up refused on both projects: script tested (`scripts/check-signup.test.mjs`); the run is Live.
- Settings persist on another device; failed save keeps input; Back after sign out: Test, e2e `settings`.
- Unknown time zone refused by the database: Test, db `profiles`.
- All texts in both languages: Test, unit `messages`.
- Accessibility, keyboard, phone and desktop, light and dark, installable: Test, e2e `quality`.
- Failing checks block production; hosting in Montreal; one rollback tried: Live (`docs/setup.md`).

## Phase 2: items and history
- Add, edit, delete with confirmation, archive, restore, search, filter: Test, e2e `items`.
- Invalid input is refused: Test, unit `items`, db `items`.
- A double press makes one item: Test, db `items`.
- 501st active item refused with an explanation: Test, db `limits`.
- Renew, cancel, skip, undo and correct; history newest first: Test, db `items`, e2e `items`.
- Recurrence, month ends, leap years; a changed date rebuilds reminders: Test, db `dates`.
- Two users are separated: Test, db `items`, `rights`.
- Backup restores into an empty project: Test, `scripts/restore-check.sh` in GitHub; on the real backup, Live.

## Phase 3: reminders
- 99% delivered within 10 minutes: Live (`job_runs`).
- A job run twice or late makes no duplicate: Test, db `delivery`.
- Due, day-after, self-renewing and after-outage notices: Test, db `delivery`.
- Snooze and move leave the due date; past a self-renewing date refused: Test, db `delivery`, e2e `notifications`.
- Centre: open and mark read, mark all, open the item: Test, db `delivery`, e2e `notifications`.
- Push address allow list, 10 devices, five retries, dead device removed: Test, db `delivery`, unit `send-push`.
- No cost or notes in a push: Test, unit `send-push`.
- Push on a real iPhone and Android: Live.
- The job reports its health: Test, db `delivery`, unit `health`.
- Server faults are recorded without message or address: Test, unit `errors`, db `delivery` (browser faults are not recorded).

## Phase 4: calendar
- Move by drag and by date picker; failed save puts it back: Test, e2e `calendar`.
- A phone opens on the agenda, a wide screen on the month: Test, e2e `calendar`.
- Month, day and agenda views, category filter: Test, e2e `calendar`, unit `calendar`; week view and Today are Code.
- "+2 more" on a full day: Code (`components/calendar-board.tsx`).
- Feed create, replace, off; single item download; separation: Test, unit `feed`, db `calendar`, e2e `feed`.
- Feed works in Google, Apple and Outlook: Live.

## Phase 5: dashboard and analytics
- Dashboard figures, lists and quick actions: Test, db `dashboard`, unit `cards`, e2e `dashboard`.
- Analytics groups and filters: Test, db `dashboard`, unit `figures`; an empty dashboard, e2e `dashboard`.
- Figures are right with 500 active items: Test, db `volume` (one JSON value from the database, so no row cap).
- Two users are separated: Test, db `dashboard`.
- Main content within 2.5 s on 4G: measured against the stand-in, see below; on the live site, Live.

## Phase 6: launch
- Onboarding, export, account deletion, sign out everywhere: Test, e2e `account`, db `leaving`, unit `export`, `account-data`.
- Export is safe to open in a spreadsheet: Test, unit `export`.
- Privacy page in both languages without sign-in: Test, unit `privacy`, `proxy`, `messages`.
- Records are deleted after 30 days and 12 months: Test, db `retention`.
- Second restore test; a deleted account stays deleted: Test, `scripts/restore-check.sh`; on the real backup, Live.
- WCAG 2.2 AA, browser targets, screens reviewed: e2e `quality` covers automated checks; the review is Live.
- Three to five invited people for two weeks: Live.

## Release 1.1
- A. Cancel-by and reminder dates at month end and leap year: Test, db `terms`.
- A. Paused items send nothing; another user cannot change them: Test, db `terms`.
- B. Forecast totals equal the listed dates: Test, unit `forecast`, db `calendar`.
- C. Import: good, bad and repeated rows, 501 refused, formulas as text: Test, unit `import`, db `bulk`, e2e `import`.
- D. Bulk change is all or nothing, 100 at most: Test, db `bulk`, e2e `bulk`.
- E. Three reminders make one push; 10 reminder sets: Test, unit `send-push`, db `reminder_sets`.
- E. Templates and day view: Test, unit `templates`, e2e `calendar`.
- F. No offline copy after sign-out; save is off offline: Test, e2e `offline`, unit `service-worker`.

## Release 2.0
- A. History, payments, one price-rise notice, actual against expected: Test, db `prices`, unit `money`.
- B. Simulator equals a hand calculation and writes nothing; overlap; planner: Test, unit `savings`, e2e `savings`.
- C. Levels, score, same-day conflicts: Test, unit `priorities`.
- D. Own categories and fields are private; 20 categories, 10 fields: Test, db `organising`.
- D. Hostile calendar file is plain text: Test, unit `read-calendar`.
- D. Templates, timeline, dashboard cards, calendar import: Test, unit `custom`, `timeline`, e2e `custom`.
- E. A rule runs once; 20 rules; 20 checklist steps; suggestions: Test, db `rules`, unit `rules`, e2e `rules`.
- F. Reports equal the lists and print; periods side by side: Test, unit `reports`, e2e `reports`.
- F. Account history, no IP address, 12 months: Test, db `activity`, `retention`.
- G. Attached files, two users separated, limits: database Test, db `documents`, unit `sweep`, `document-file`.
- G. Screens, download, warning text: Test, e2e `files`, unit `documents-store`.
- G. Run the migration, redeploy `send-push`, check headers, size limit and link expiry: Live.

## Browser QA pass

2026-12-30, built app with the stand-in database, installed Edge, 390 and 1440 px.

Checked:
- Automated (e2e `quality`), public and signed-in screens: accessibility rules in light and dark, keyboard reach and visible focus, no sideways scrolling.
- By eye: signed-in screens in English light and French dark with data, and in English light empty; start page, sign-in notice and privacy page in English light and French dark.
- Fixed: an unknown address showed the framework's bare page; very large amounts and long names spilled out of their boxes. Both now have a test in e2e `quality`.

Not checked:
- A real phone, Safari, Firefox and a screen reader.
- French light and English dark by eye (accessibility rules only).
- Every "could not load" state: only those the other e2e tests force.
- Dialogs by keyboard beyond what the e2e tests do.
- Reduced motion on signed-in screens (the styles were read, not exercised).
- Google's own sign-in button, live storage and the live site.

## Held or never built (needs the owner's decision)
Held by the 2.0 specification:
- E-mail notices, mail scanning, AI reading of files, malware scanning.
- Google and Outlook connections, exchange rates, price comparison, provider directory, scheduled reports.

In the roadmap's feature list but not built:
- Files: a vault, folders, tags, preview, versions, search inside files, retention rules, missing-document checks (excluded by the attachments design).
- Browser-side error recording and performance monitoring.

## Speed measured

2026-12-30, on the owner's computer. Built app, stand-in database (`tests/e2e/fake-supabase.mjs`) holding 500 items. Edge at 390 by 844, processor slowed 4 times, network 1.6 Mbps down, 750 kbps up, 150 ms delay, nothing cached. Largest contentful paint, 5 runs per screen.

| Screen | Median | Slowest | Transferred |
|---|---|---|---|
| Dashboard | 0.91 s | 1.00 s | 421 kB |
| Analytics | 0.92 s | 0.94 s | 660 kB |
| Items | 2.42 s | 2.46 s | 388 kB |
| Calendar | 0.79 s | 0.80 s | 441 kB |

Items passes with under 0.1 s to spare as measured, but these runs overstate it: antivirus software on the computer unpacked the compressed pages before they reached the browser. Fetched without it, the Items page sends 30 kB of HTML and not 158 kB (Dashboard 33 and not 199, Analytics 58 and not 439, Calendar 35 and not 147). At 1.6 Mbps that puts Items near 1.8 s. That figure is worked out, not measured.

What this cannot show: real database query time, the network between Vercel and Supabase, a cold start, delivery from a CDN, and a real phone. Expect the live site to be slower, mostly on Items.
