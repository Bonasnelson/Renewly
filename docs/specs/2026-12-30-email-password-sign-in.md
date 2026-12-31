# Sign up and sign in with email and password

Status: approved by the owner on 2026-12-30, with Turnstile. Changes decision 2 in `docs/decisions.md`.

## Goal
People without a Google account can use Renewly. Google sign-in stays. Cost stays $0, with no domain.

## Screens (English and French)
| Address | Contents |
|---|---|
| `/[locale]/sign-up` | Email, password, age and privacy notice, Google button. Then "check your email". |
| `/[locale]/sign-in` | Email, password, Google button, "Forgot password?" |
| `/[locale]/forgot-password` | Email. Always answers "if an account exists, we sent a link". |
| `/[locale]/confirm` | Password and "Confirm my address", reached from the emailed link. |
| `/[locale]/reset-password` | New password, reached from the emailed link. |
| Landing page | Keeps the Google button, adds "Create an account" and "Sign in with email". |

Every screen has its busy, error, offline and success states, works with the keyboard, and fits 390 px.

Design and prototype: `docs/design/sign-in-up.md`, `docs/design/sign-in-up.html`.

## Rules
- An address must be confirmed by email before the first sign-in.
- Password: at least 10 characters. No forced symbols. The leaked-password check needs a paid Supabase plan, so there is none.
- No screen reveals whether an address has an account. The server gives the same answer when the email limit is reached, so the limit cannot reveal it either.
- The emailed link works on another device (token checked on the server, at `/auth/confirm`).
- After a password reset, other sessions are signed out.
- Confirming asks for a password and sets it, so whoever holds the mailbox chooses it, not whoever signed up first (Supabase keeps the first password of a repeated sign-up). A password that is too short is refused before the link is used. If setting it fails for another reason, the old one is replaced with a random one and the person chooses at `/reset-password`.
- An account whose address is not confirmed is deleted 7 days after the last message sent for it.
- Setting a password needs an emailed link used in the last 10 minutes (the signed `amr` claim of the session).
- Answers about an address take a minimum time (3 s where mail is sent, 1 s at sign-in), so the delay does not reveal whether it has an account.
- The `next` address is checked with the existing `returnPath`.
- Same address with Google and a password is one account. Supabase drops an unconfirmed password identity when Google links, which stops someone claiming an address in advance.
- The sign-up list (`refuse_unlisted_email`) applies to both ways of signing up while the hook is on.

## Sending email
Supabase's own sender reaches only the project team, 2 messages an hour. Use a Gmail account made only for Renewly, with 2-Step Verification and an app password, entered by the owner in Supabase. Never in the repository or in chat.

Limits and risks: Supabase allows 30 messages an hour once a custom sender is set; Gmail allows about 500 a day; Google may lock the account or stop app passwords; messages may land in spam.

## Open: protection against bots
Without it, a bot can use up the 30 messages an hour and block real people. Proposed: Cloudflare Turnstile (free). It needs a Cloudflare account, one script on these forms, a change to the content security policy and a line on the privacy page.

## Privacy
Passwords are stored hashed by Supabase; the app never stores or logs them. Google receives the address and the message to send it, outside Canada. The privacy page says both.

## Owner steps (test project first)
1. Create the Gmail account, turn on 2-Step Verification, make an app password.
2. Supabase: set the sender, turn on the Email provider with "Confirm email", paste the two email templates, set the site and redirect addresses.
3. Try sign-up and reset with a real address on a phone.

## Tasks
1. Server actions and `/auth/confirm`, with unit tests for the rules above.
2. The four screens and the landing links, EN and FR, with browser and accessibility tests.
3. Bilingual email templates, local configuration with confirmation on, a test against a real database in CI.
4. Check the flows that assume Google (account deletion, settings, backup), privacy page, decision record, `docs/setup.md`.
5. Security review of the whole change before any push.

## Not included
Magic links, other providers, two-factor sign-in, changing the email address.

## Done when
A new address can sign up, confirm, sign in, reset the password and delete the account on the test project; the checks pass; the owner has tried it on a phone.

## Sources (read 2026-12-30)
- https://supabase.com/docs/guides/auth/auth-smtp
- https://supabase.com/docs/guides/auth/rate-limits
- https://supabase.com/docs/guides/auth/auth-identity-linking
- https://supabase.com/docs/guides/auth/password-security
- https://supabase.com/docs/guides/auth/auth-captcha
- https://support.google.com/mail/answer/22839
