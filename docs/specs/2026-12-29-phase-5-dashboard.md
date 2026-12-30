# Phase 5: dashboard and analytics
Status: approved 2026-12-29 (the owner asked to continue through all features). Requirements: `docs/requirements/PRD.md` features 10 and 11 and "Quality targets".

Goal: the owner sees what needs a decision and their year ahead, with figures that match the lists.

Non-goals: forecasts, reports, dashboard customizing, currency conversion.

## Approach
Every figure comes from database functions shared by the dashboard, Analytics and the owner's own measure. Each figure opens a list built from the same conditions, so counts agree. Charts are plain markup; Recharts is added only if a chart proves to need it.

## Files and interfaces
- Database functions for dashboard figures, analytics groups and the share handled on time, with tests.
- Pages: `/dashboard` (first page after sign-in from this phase), `/analytics`; message files `dashboard.json` and `analytics.json`.

## Rules that must hold
- The share handled on time, periods, amounts due, recurring totals and yearly cost are calculated as written in PRD 11.
- One currency at a time, nothing converted. Unknown cost is left out and counted beside the figure.
- "Today" is the user's day. No history yet shows "not enough history", not 0%. No items shows the first step, not zeros.

## Risks
| Risk | Guard |
|---|---|
| A figure disagrees with its list | One condition for both; tests compare them |
| Slow with many items | Test with 500 items and 5,000 reminders |
| Charts unreadable for some users | Amounts written, not colour alone, both themes |

## Acceptance criteria
- [ ] Dashboard order, actions on the spot, figures, charts and recent activity as in PRD 10.
- [ ] Every analytics group and filter as in PRD 11, checked against made-up records, including an empty account and 500 items.
- [ ] Main content within 2.5 seconds on a mid-range phone on 4G.
- [ ] Separation: a user's figures include only their own data.
- [ ] Both languages, both themes, 390 and 1440 px, keyboard use, automatic accessibility check.

## Needed from the owner
- A look at the figures against their own items.
