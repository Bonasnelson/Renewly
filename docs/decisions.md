# Decisions

## 1. Free public product for Canada, in English and French

- Date: 2026-12-29. Status: Accepted by the user
- Context: the audience decides how much security, privacy and polish is justified.
- Decision: strangers can sign up, at no charge. Both languages from the first release, because adding one later is costlier.
- Alternatives: household only, portfolio only, commercial product.
- Consequences: privacy policy, abuse protection, backups and account deletion are part of 1.0. All text goes through translation files. Reconsider if the product becomes paid.
- Evidence: owner's answers.

## 2. Google sign-in and no email, at $0 without a domain

- Date: 2026-12-29. Status: Accepted by the user
- Context: the owner wants $0 and no domain. Supabase's built-in email only reaches the project team, at 2 emails an hour. Brevo replaces free Gmail senders and warns of spam.
- Decision: Google is the only sign-in. Reminders are shown in the app and in a private calendar feed (browser push added by decision 6).
- Alternatives: buy a domain before launch (reliable email, yearly cost); send from a Gmail account (low limits, may be locked).
- Consequences: no password to store or reset. People without a Google account cannot join. The feed link must be secret and revocable. Reconsider when a domain is bought or if reminders are missed.
- Evidence: https://supabase.com/docs/guides/auth/auth-smtp, https://help.brevo.com/hc/en-us/articles/14925263522578 (search summaries seen 2026-12-29; full pages to be read at Gate 3)

## 3. One merged plan, released in stages

- Date: 2026-12-29. Status: Accepted by the user
- Context: the two source plans define different first releases.
- Decision: a 1.0 built on tracking and reminding, then 1.1, 2.0 and 3.0. No attachments before 2.0 and no workspaces before 3.0.
- Alternatives: launch all of the larger 1.0 at once; include document scanning at launch.
- Consequences: earlier feedback and no sensitive files at launch. The detailed contents are approved at Gate 2.
- Evidence: owner's answers.

## 4. Due dates are occurrences, separate from reminders

- Date: 2026-12-29. Status: Accepted by the user
- Context: overwriting one due date loses history and makes forecasts and recurring reminders unreliable.
- Decision: an item has a recurrence rule and dated occurrences. A renewal adds the next occurrence. Reminders belong to an occurrence, and moving one never changes the due date.
- Alternatives: a single due date on the item, simpler but it would need a risky migration later.
- Consequences: a slightly larger schema from the first phase. Due dates are stored as dates without a time.
- Evidence: owner's source plans.

## 5. No identity numbers

- Date: 2026-12-29. Status: Accepted by the user
- Context: a name and an expiration date are enough to remind someone.
- Decision: no field for passport, licence or policy numbers, and a hint in notes not to enter them.
- Alternatives: encrypted fields, which add risk without helping reminders.
- Consequences: less harm if data leaks. Revisit with the document vault in 2.0.
- Evidence: owner's source plans.

## 6. Browser push in 1.0

- Date: 2026-12-29. Status: Accepted by the user
- Context: without email, only a calendar feed would reach people outside the app, and it may update slowly.
- Decision: add browser push to 1.0, with a basic installable app for iPhone.
- Alternatives: calendar feed only; push in 1.1.
- Consequences: permission is optional and asked only when useful. The app must work without it. Reconsider if the Gate 3 checks fail.
- Evidence: none yet; cost, domain and iPhone behaviour are checked at Gate 3.
