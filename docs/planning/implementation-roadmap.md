# Renewly roadmap

Status: approved at Gate 2 on 2026-12-29. It merges both source plans, checked section by section; each feature has one place. Build phases for 1.0 are added at Gate 4.

## 1.0: launch
| Area | Features |
|---|---|
| Account | Google sign-in, sign out everywhere, onboarding, language, timezone, currency, default reminders and time, notification preferences, data export (CSV and JSON), account deletion |
| Items | Seven categories, due date type, create, edit, delete, archive, search, filter, sort, notes, cost, automatic renewal |
| Lifecycle | Recurrence (monthly, annual, custom interval), occurrences, renew, cancel, dismiss, change due date, full item history |
| Reminders | Several per item, chosen offsets or custom date, repeated for each new occurrence, snooze, move one or the whole series |
| Notifications | Notification centre, unread badge, read state, history, sent once, retries, late catch-up after an outage, a warning on the due date and when overdue |
| Calendar | Month, week and agenda; due dates fixed, reminders draggable; undo, restore on failure, date picker, keyboard use, category filter |
| Outside the app | Browser push, basic installable app, private calendar feed (one way), ICS download |
| Dashboard | KPI cards, upcoming renewals, expiration and category distribution, recent activity, quick actions |
| Analytics | Items by category, deadlines by month, status, recurring cost by month, year and category, share handled on time, filters |
| Foundations | Per-user data isolation, server-side checks, rate limits, off-site backup with tested restore, error tracking, job health check, structured logs, privacy policy, accessibility, phone and desktop layouts |

## 1.1: faster and richer tracking
- Free trials, contract end dates, last safe cancellation date; paused, pending-cancellation and reactivated states
- Expense forecast (30 and 90 days, 6 and 12 months)
- CSV import with spreadsheet template, validation report and duplicate detection
- Bulk create, edit, archive, reminders and rescheduling
- Reminder templates, grouped notifications, day view
- Offline reading, connection status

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
