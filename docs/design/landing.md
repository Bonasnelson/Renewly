# Design: public landing page

Cycle: feature. Status: approved 2026-12-30 (owner picked proposal "B+C: Bold night"; lead approved the build).

Audit: replaces the green Passport landing page built earlier the same day. Kept: Google sign-in with its error states, language switcher, privacy link, return to the asked page, signed-in redirect, static prerendering.

References: `docs/design/landing-proposals/bc.html`, the owner's pick from the proposals.

Problem and task: a visitor has to understand what Renewly does and sign in.

Structure: header; hero with sign-in and an example dashboard; band of things to track; three facts; features; three steps; reminder timeline; notifications; free trials; cost totals; fan of example cards; data ownership; questions; closing call; footer.

States: sign-in errors, deleted account, sign-in not set up, offline, motion paused.

Motion: CSS only. The headline rises; sections, bars, phone messages, the countdown and the footer word follow the scroll; the background, the band and a few details loop and can be paused. With reduced motion, or a browser without scroll timelines, everything is in place.

Accessibility: 44px targets, visible focus, orange on white only for large text, decorative words drawn by CSS, the second copy of the band hidden from screen readers.

Changed from the proposal, to stay true to the app:

- Headline: "Don’t pay for a date you forgot", not "Never pay…".
- Reminders: up to 10 for each date, not "as many as you like".
- The calendar link shows dates; it does not send reminders.
- A decision is renew, cancel or skip; Renewly cancels nothing with a provider.
- Notification examples use the app's real wording and say that names are optional.
- The download holds items and history, not attached files.
- Deletion says that backups expire within 30 days.

Decisions: no animation library and no scroll observer (CSS scroll timelines); no counting numbers; no switch between proposals.
