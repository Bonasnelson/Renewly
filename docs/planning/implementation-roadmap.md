# Renewly roadmap

Status: approved at Gate 2 on 2026-12-29. It merges both source plans, checked section by section; each feature has one place. Build phases for 1.0: approved at Gate 4.

## 1.0: launch
| Area | Features |
|---|---|
| Account | Google sign-in, invited people only until launch, sign out, sign out everywhere, onboarding, language, timezone, currency, default reminders and time, notification preferences, data export (CSV and JSON), account deletion |
| Items | Seven categories, due date type, create, edit, delete, archive, search, filter, sort, notes, cost, automatic renewal |
| Lifecycle | Recurrence (monthly, annual, custom interval), occurrences, renew, cancel, no action needed, correct the last action, change due date, full item history |
| Reminders | Several per item, chosen offsets or custom date, repeated for each new occurrence, snooze, move one or the whole series |
| Notifications | Notification centre, unread badge, read state, history, sent once, retries, late catch-up after an outage, a warning on the due date and when overdue |
| Calendar | Month, week and agenda; due dates fixed, reminders draggable, future repeats shown as expected; undo, restore on failure, date picker, keyboard use, category filter |
| Outside the app | Browser push, basic installable app, private calendar feed (one way), ICS download |
| Dashboard | KPI cards, upcoming renewals, expiration and category distribution, recent activity, quick actions |
| Analytics | Keeping up, current status, dates ahead, recurring cost, reminder results, things worth fixing, filters (PRD 11) |
| Foundations | Per-user data isolation, server-side checks, rate limits, off-site backup with tested restore, error tracking, job health check, structured logs, privacy policy, accessibility, phone and desktop layouts |

### Build phases for 1.0
Each phase is deployed, gets its own plan and approval, and ends with something the owner can try.

**Before phase 1:** 3 to 5 likely users fill in the add form of the prototype with their own dates, without saving anything. If typing items by hand puts them off, the plan is reviewed before any code.

**Whose data:** made-up data only until the restore test at the end of phase 2 has passed; then the owner's own; invited people in phase 6 once export, deletion and the full privacy policy work; everyone at launch. New accounts are limited to an address list until then.

| Phase | Contents | Needs | Main risk | Tests | What you can try |
|---|---|---|---|---|---|
| **1. Sign-in and foundations** | Setup guide for the three accounts; first version of the privacy page with a contact address, which Google asks for; then Google sign-in on the live free address, and stop if refused. Address list, sign out, profile, user separation and rights, both languages, both themes, navigation, installable app (name and icons), Settings with language, timezone and theme, automatic checks | Google, Supabase and Vercel accounts | Google refuses the address (decision 8); the choice of a domain must be made before any outside user | Sign-in on iPhone (also installed), Android and desktop; separation between two users; other sign-in methods refused | Sign in on your phone, change language |
| **2. Items and history** | Add, edit, delete, archive, restore, search and filter; recurrence; renew, cancel, no action needed, undo, correct; history; reminder rules created with each item; Settings with currency, reminder time and default reminders; nightly backup and **restore test** | 1 | Wrong dates at month ends and leap years | Date rules, limits, two changes at once, restore | Enter your real renewals and renew one |
| **3. Reminders** | Delivery job, chosen dates, snooze, notification centre, due and overdue notices, automatic renewal, push with its full setup flow and device list, health check, error log | 2 | Lost or repeated reminders | Job run twice, late and during a change; 5,000 reminders; push on real phones | Get a reminder on your phone |
| **4. Calendar** | Month, week, agenda, expected dates; drag, undo, date picker; private feed and calendar file | 3 | Dragging on touch and by keyboard | **Main acceptance test**; feed in three calendar apps | Drag a reminder and see it arrive on the new day |
| **5. Dashboard and analytics** | Decisions on the spot, figures, charts, filters, recent activity. Until then the Items page is the first page | 2, 3 | Figures that disagree with the lists | Figures against records; empty and 500-item accounts | See your year ahead |
| **6. Ready for the public** | Onboarding, export, account deletion, sign out everywhere, full privacy policy, landing page, second restore test, accessibility and speed checks, review of the real screens; then 3 to 5 invited people use it for two weeks; then the address list is lifted | 1 to 5 | Launching before it is safe | Restore, deletion, full pass on phone and desktop | Give the address to a friend |

After launch: look at the share handled on time, errors and usage every week for a month, then decide what 1.1 contains.

## 1.1: faster and richer tracking
- Free trials, contract end dates, last safe cancellation date; paused, pending-cancellation and reactivated states
- Expense forecast (30 and 90 days, 6 and 12 months)
- CSV import with spreadsheet template, validation report and duplicate detection
- Bulk create, edit, archive, reminders and rescheduling
- Reminder templates, grouped notifications, day view
- Offline reading, connection status (1.0 only says that nothing was saved)

## 2.0: documents and automation
- **Documents:** attachments, vault, folders and tags, preview, versions, text search, signed links, encryption, malware scanning, retention controls, automatic link to items, access history, completeness checker, renewal checklists
- **Extraction:** upload or photo, classification, OCR, confidence per field, conflicting dates, several items per file, duplicate files, extraction record; the user always confirms
- **Subscriptions:** price history, introductory prices and discounts, price alerts, payment records, comparison, overlap detection, health score, cancellation guide and planner, provider directory
- **Money:** savings simulator, plan and provider price comparison, monthly against annual billing, exchange rates, actual against expected spending
- **Automation:** suggested schedules, escalation, conditional reminders, action reminders, rule builder with execution history
- **Priorities:** readiness score, risk levels with user override, same-day conflict detection
- **Customizing:** custom categories, fields, colours and icons; category workflows; life-event templates; dashboard widgets; timeline view
- **Connections:** Google and Outlook calendars, calendar import, Gmail and Outlook mail scanning with consent, disconnect and revoke, consent controls per connection and for AI processing
- **Reports:** annual, spending, obligations, expired, price change, warranty, missed reminder and savings reports; PDF; historical comparison; advanced KPIs; scheduled reports
- **Email (needs a domain):** reminder emails, daily or weekly digest, report delivery
- **Operations:** login history, security audit log, performance monitoring

## 3.0: connected platform
- **Assistant:** questions, summaries, document explanations, category suggestions, savings analysis and action checklists, with sources and permissions
- **Shared workspaces:** family, household, small business and teams; invitations, roles, dependants, assigned items, shared calendar and reminders, per-document permissions, family reports
- **Assets:** vehicles, appliances and equipment; maintenance by time or distance, service history, maintenance reports
- **Connections:** bank data, automatic subscription detection, cloud storage import, two-way calendar sync, public API, webhooks
- **Devices:** offline editing with conflict handling, mobile app with push
- **Privacy tier:** client-side encryption, to be studied

## Will not be built
- Fields for identity numbers.
- Claims that a subscription was cancelled without confirmation from the provider.
- Judgments on whether a document or insurance cover is legally valid.
- Dates saved from a scan without the user's confirmation.
- Our own passwords, password recovery and multi-factor sign-in while Google is the only sign-in; Google handles these.
