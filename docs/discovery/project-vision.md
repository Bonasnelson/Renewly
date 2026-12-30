# Renewly: project vision

Status: Gate 4 approved 2026-12-29 (specification, design and prototype). Next: Gate 5, spec and plan for phase 1.

## Description
A free, public web app that tracks what expires or renews, reminds people in time, and records what they did about it.

It answers three questions: what do I have that expires or renews, what needs attention soon, and when do I want to deal with it?

## Problem
Renewals and expirations are scattered across emails, papers and accounts. People pay for things they meant to cancel and miss deadlines that matter.

## Audience
People in Canada, in English and French, managing their own obligations. Working personas, not yet confirmed with real users:

| Persona | Job | Today | What slows them down |
|---|---|---|---|
| Subscriber | Cancel or keep each subscription before it bills | Notices the charge on a statement | No view of what bills next |
| Household organizer | Keep insurance, vehicle and warranty dates under control | Papers, email, memory | Dates live in many places |
| Traveller or professional | Renew a passport, visa or certification in time | A calendar entry, if any | Renewal takes weeks, so one late reminder is useless |

## Objectives
1. Adding an item with its reminders is quick enough to do on the spot.
2. A reminder arrives on the chosen day, once.
3. Every due item ends in a recorded action.

## Success measures
| Measure | How | Target | Baseline |
|---|---|---|---|
| **Main:** due items handled on time | Occurrences marked renewed, cancelled or no action needed on or before the due date, divided by the occurrences that came due. Exact rules: PRD 11 | 60%, a starting target not based on data | Unknown; measured from launch |
| Reminder reliability | Reminders delivered exactly once, within the agreed delay | 99% within 10 minutes, no duplicates | Unknown |

Items that renew by themselves are the weak point of the main measure: they need no action to continue. They count only when the user confirms the decision; the number left out is always shown.

## Constraints
- $0 per month and no domain.
- No deadline. Each phase needs approval.

## Assumptions
| Assumption | If wrong | How to check | Result |
|---|---|---|---|
| Calendar apps refresh feeds quickly and show alerts from them | Reminders arrive late or silently | Official docs, then a small test | Not safe to rely on: the feed only shows dates |
| Browser push is free, needs no domain, and works on iPhone once the app is on the home screen | Weaker reminders outside the app | Official docs, then a test on a real phone | Supported by the docs; phone test in the reminders phase |
| Google sign-in can go public on a free hosting address | No public launch without a domain | Google's verification rules | Unresolved: the rules conflict. Tested first in phase 1 |
| Free database tier is safe enough without managed backups | Data loss or downtime | Design an off-site backup with a tested restore | Designed; restore tested at the end of phase 2, before any real data |
| Free hosting terms cover a free public product | Forced move or cost | Read the full terms | Yes while non-commercial: no payments, ads or donations |
| Users accept Google as the only way to sign in | Lost sign-ups | Ask 3 to 5 likely users | Open |
| People will type their items by hand | Empty accounts | Watch 3 to 5 people fill in the prototype's add form, before phase 1 | Open |

## Risks
See the pre-mortem in `research.md`.

## Rejected ideas
- Email reminders at launch: they need a domain (decision 2).
- Launching with every feature of both source plans at once (decision 3).
