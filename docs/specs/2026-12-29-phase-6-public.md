# Phase 6: ready for the public
Status: approved 2026-12-29 (the owner asked to continue through all features). Lifting the address list stays the owner's decision. Requirements: `docs/requirements/PRD.md` features 2 and 12, "Quality targets" and "Tests"; `docs/planning/implementation-roadmap.md` phase 6.

Goal: a stranger can sign up safely, take their data and leave.

Non-goals: anything in 1.1 or later.

## Approach
Finish the account features, then check the whole product, then invite 3 to 5 people for two weeks, then lift the address list.

## Files and interfaces
- Functions `export_data`, `delete_account` (deletes only the caller), `sign_out_everywhere`, onboarding fields in `profiles`; table `deletions`.
- Pages: `/onboarding`, `/settings/export`, account deletion and sign out everywhere in Settings, full privacy policy, landing page.

## Rules that must hold
- Export: everything as JSON; items and occurrences as CSV that a spreadsheet cannot run as a formula.
- Deletion: export offered, a word typed to confirm, everything removed at once; `deletions` records it so a restore removes it again. Backups expire within 30 days, and the page says so.
- Onboarding left halfway keeps the defaults and never blocks the app.
- The privacy policy matches what the product does, in both languages, without signing in.

## Risks
| Risk | Guard |
|---|---|
| Launching before it is safe | The address list stays until every criterion passes |
| Deletion misses data | Test that no row of the user remains in any table |
| Privacy duties in Canada and Quebec | Official sources; anything needing a lawyer is flagged to the owner |

## Acceptance criteria
- [ ] Onboarding, export, account deletion and sign out everywhere work as in PRD 2 and 12.
- [ ] Second restore test passes, and a deleted account stays deleted after it.
- [ ] Accessibility (WCAG 2.2 AA), speed and browser targets checked; real screens reviewed.
- [ ] 3 to 5 invited people used it for two weeks and the blocking findings are fixed.

## Needed from the owner
- The people to invite, the privacy contact, and the go-ahead to lift the address list.
