# Renewly: project vision

Status: Gate 2 approved 2026-12-29. Next: Gate 3, research and technical direction.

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
| **Main:** due items handled on time | Occurrences marked renewed, cancelled or dismissed on or before the due date, divided by all occurrences that came due | 60%, a starting target not based on data | Unknown; measured from launch |
| Reminder reliability | Reminders delivered exactly once, within the agreed delay | Set at Gate 4 | Unknown |

Items that renew by themselves are the weak point of the main measure: they need no action to continue. They count only when the user confirms the decision.

## Constraints
- $0 per month and no domain.
- No deadline. Each phase needs approval.

## Assumptions
| Assumption | If wrong | How to check | Result |
|---|---|---|---|
| Calendar apps refresh feeds quickly and show alerts from them | Reminders arrive late or silently | Official docs, then a small test | Open, Gate 3 |
| Browser push is free, needs no domain, and works on iPhone once the app is on the home screen | Weaker reminders outside the app | Official docs, then a test on a real phone | Open, Gate 3 |
| Google sign-in can go public on a free hosting address | No public launch without a domain | Google's verification rules | Open, Gate 3 |
| Free database tier is safe enough without managed backups | Data loss or downtime | Design an off-site backup with a tested restore | Open, Gate 3 |
| Free hosting terms cover a free public product | Forced move or cost | Read the full terms | Open, Gate 3 |
| Users accept Google as the only way to sign in | Lost sign-ups | Ask 3 to 5 likely users | Open |
| People will type their items by hand | Empty accounts | Watch 3 to 5 people add their first 5 items | Open |

## Risks
The full pre-mortem is written at Gate 3.

## Rejected ideas
- Email reminders at launch: they need a domain (decision 2).
- Launching with every feature of both source plans at once (decision 3).
