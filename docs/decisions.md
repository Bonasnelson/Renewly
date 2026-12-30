# Decisions

## 1. Free public product for Canada, in English and French

- Date: 2026-12-29. Status: Accepted by the user
- Context: the audience decides how much security, privacy and polish is justified.
- Decision: strangers can sign up, at no charge. Both languages from the first release, because adding one later is costlier.
- Alternatives: household only, portfolio only, commercial product.
- Consequences: privacy policy, abuse protection, backups and account deletion are part of 1.0. All text goes through translation files. Reconsider if the product becomes paid.
- Evidence: owner's answers.

## 2. Google sign-in and no email, at $0 without a domain

- Date: 2026-12-29. Status: Replaced by decision 15 on 2026-12-30 (was accepted by the user)
- Context: the owner wants $0 and no domain. Supabase's built-in email only reaches the project team, at 2 emails an hour. Brevo replaces free Gmail senders and warns of spam.
- Decision: Google is the only sign-in. Reminders are shown in the app and in a private calendar feed (browser push added by decision 6).
- Alternatives: buy a domain before launch (reliable email, yearly cost); send from a Gmail account (low limits, may be locked).
- Consequences: no password to store or reset. People without a Google account cannot join. The feed link must be secret and revocable. Reconsider when a domain is bought or if reminders are missed.
- Evidence: https://supabase.com/docs/guides/auth/auth-smtp, https://help.brevo.com/hc/en-us/articles/14925263522578 (search summaries seen 2026-12-29). Google's rules for a free address: `docs/discovery/research.md`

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
- Evidence: https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ (search summary, 2026-12-29); a test on a real iPhone remains.

## 7. Next.js, Supabase and Vercel

- Date: 2026-12-29. Status: Accepted by the user
- Context: 1.0 needs related, dated records, strict separation between users, Google sign-in and a frequent reminder job, at $0.
- Decision: Next.js on Vercel; Supabase for database, sign-in and scheduled jobs; both in Canada. FullCalendar's free packages for the calendar.
- Alternatives: Cloudflare Workers with D1 (separation between users only in our own code, no guaranteed Canadian storage); Firebase (functions need a billing account).
- Consequences: the database region cannot be changed later. We make our own backups. No payments, ads or donations on Vercel's free plan. Postgres and Next.js can both move to another host.
- Evidence: `docs/discovery/research.md`

## 8. Try the free address first, buy a domain only if needed

- Date: 2026-12-29. Status: Accepted by the user
- Context: Google's rules do not settle whether sign-in may go public on a free hosting address.
- Decision: the first task of phase 1 is a deployed sign-in test. If Google refuses, stop and decide on a domain.
- Alternatives: buy a domain now, which removes the risk, allows verified branding and makes email possible, for a yearly cost.
- Consequences: until the brand is verified, the sign-in screen shows the hosting address instead of "Renewly".
- Evidence: `docs/discovery/research.md`

## 9. Design as if Quebec's privacy law applies

- Date: 2026-12-29. Status: Accepted by the user
- Context: it is unresolved whether the law covers a free app run by one person.
- Decision: follow its main duties from the start, and get an answer before public launch.
- Alternatives: assume it does not apply; exclude Quebec, which defeats much of the purpose of French.
- Consequences: a short privacy impact assessment at Gate 4, and a published title and contact address for the person responsible.
- Evidence: `docs/discovery/research.md`

## 10. Rules and user separation live in the database

- Date: 2026-12-29. Status: Accepted
- Context: the database can be reached from the internet with a public key, and one mistake in a page must not expose or break data.
- Decision: separation between users, limits and actions on several rows are enforced in Postgres. The website holds no key that bypasses them.
- Alternatives: rules in the website only, which is quicker to write but leaves the database open; a separate API server, one more thing to run.
- Consequences: more SQL and database tests. The rules move with the data to any Postgres host.
- Evidence: `docs/architecture/technical-architecture.md`

## 11. Invited people only until launch

- Date: 2026-12-29. Status: Accepted by the user
- Context: the site is on the internet from phase 1, before export, deletion and a tested restore exist.
- Decision: only addresses on a list can create an account until launch. A restore is tested at the end of phase 2, before any real data. The add form is shown to 3 to 5 people before phase 1.
- Alternatives: open from the start; keep everything on the owner's computer, which would not test Google sign-in or push.
- Consequences: testers must be added by hand. The phase order is unchanged.
- Evidence: `docs/planning/implementation-roadmap.md`

## 12. Items that renew by themselves are never overdue

- Date: 2026-12-29. Status: Accepted by the user
- Context: a subscription continues when nobody acts, so "overdue" is wrong, and a reminder after the due date would concern a period already paid.
- Decision: they move to their next date the day after the due date. No reminder or snooze is allowed past the due date. Undecided dates are left out of the main measure, and their number is shown. Future repeats appear in the app's calendar as expected dates, not in the calendar feed.
- Alternatives: treat them like other items, which fills the dashboard with false alarms.
- Consequences: one rule more in reminders, the calendar and Analytics.
- Evidence: `docs/requirements/PRD.md`

## 13. No add-form test before phase 1

- Date: 2026-12-29. Status: Accepted by the user
- Context: decision 11 planned to show the add form to 3 to 5 people before phase 1.
- Decision: skip that test and start coding. The rest of decision 11 stands.
- Alternatives: test first, which delays the start.
- Consequences: problems with the add form show up later, when it is costlier to change.
- Evidence: `docs/planning/implementation-roadmap.md`

## 14. The calendar feed address may appear in the host's request logs

- Date: 2026-12-30. Status: Accepted by the lead; the owner can overrule
- Context: the phase 4 spec says the address is never written to our logs. A calendar app can only send the secret inside the address, and the host records request paths.
- Decision: our code never logs it. The privacy page says that the host's request logs do, and Settings lets the user replace or remove the address.
- Alternatives: no subscription feed, only single downloads, which drops the automatic updates.
- Consequences: anyone who can read the host's logs could read a person's feed until it is replaced.
- Evidence: `app/feed/[file]/route.ts`

## 15. Email and password sign-in beside Google, sent through Gmail, at $0 without a domain

- Date: 2026-12-30. Status: Accepted by the user. Replaces decision 2.
- Context: people without a Google account could not join. The owner still wants $0 and no domain.
- Decision: Google sign-in stays, and people may also sign up with an email address and a password that Supabase stores hashed. An address must be confirmed. The two account messages (confirm, reset) are sent by Supabase through a Gmail account made only for Renewly. The email forms are behind Cloudflare Turnstile. Reminders are still not sent by email.
- Alternatives: stay with Google only; buy a domain and use a mail service (reliable delivery, yearly cost).
- Consequences: at most 30 account messages an hour for everyone together; Gmail allows about 500 a day, may lock the account or stop app passwords, and messages may land in spam. A sent copy of each message stays in that mailbox. Cloudflare receives browser data on the email forms. Reconsider when a domain is bought or if messages do not arrive.
- Evidence: the sources in `docs/specs/2026-12-30-email-password-sign-in.md`.
