# Design: sign up and sign in with email
Cycle: feature. Status: draft, waiting for the owner. Follows `docs/specs/2026-12-30-email-password-sign-in.md` (also a draft). Prototype: `sign-in-up.html`.

## Audit
Reuse: Passport tile, field, buttons and focus ring; the Google button and its error states; `returnPath`; the landing notice text. Missing: a password field with Show, a layout for signed-out forms, texts in `messages/<language>/auth.json`.
References: none looked up. The design follows the spec, `DESIGN.md` and the current landing page.

## Problem and task
A person without a Google account has to create an account, confirm the address, sign in, and recover a lost password, without learning who else has an account.

## Structure
- Landing: keeps the Google button, adds "Create an account" and "Sign in with email" under it. The header "Sign in" goes to `/sign-in` instead of jumping to the button. The closing button still jumps to the hero.
- Signed-out screens: header (logo, language, home), form tile (440 px), example dates beside it from 900 px up (made up, labelled, due bar and reminder mark). One column on a phone, example hidden.
- One password field with Show, no "repeat password". `autocomplete` is email, new-password or current-password.

## Flows
- Sign up, check email, open the link, signed in. A used or expired link: sign in, or sign up again.
- Sign in, then dashboard or the `next` page (kept in the links between these screens).
- Forgot password, neutral answer, link, new password, other sessions signed out, dashboard.

## States
| Screen | States in the prototype |
|---|---|
| Sign up | default, busy, field errors, offline, too many emails, not open yet, Google window closed |
| Check email | success, expired or used link |
| Sign in | default, busy, field errors, wrong email or password, offline, Google window closed, success |
| Forgot password | default, busy, field error, offline, too many emails, success |
| New password | default, busy, field error, same as current, expired or used link, offline, success |

Typed values stay after an error, focus goes to the first wrong field or the message, submit is disabled while busy.
Motion: 160 ms hover, 260 ms screen entrance; with reduced motion nothing moves.

## No screen says whether an address has an account
- Sign up and forgot password answer the same way for every address. "Check your email" says "if".
- Sign in has one message for a wrong password and an unconfirmed address.
- "Not open yet" tells only that the address is not on the sign-up list.

## For the build (not verified, check in spec task 1)
- Supabase may report its email limit only when it would really send a message. Then "too many emails" would show that an account exists. The server action must give the same answer either way; keep that state only if the limit proves independent of the address. The success text already says that sending is limited.
- The same applies to the per-address wait between two messages.
- A per-network limit on sign-in attempts has no text yet.

## Owner's choices
1. Look of these screens. `DESIGN.md` says every screen but the landing page keeps Passport, so the prototype shows that. It also shows Bold night (switch at the top), which continues from the landing page but needs a yes and a change to that rule.
2. Cloudflare Turnstile: the dashed box marks its place on sign up, sign in and forgot password. No script is loaded.

## New values
No new colour, type size, radius or motion. Layout widths only: 440 px form column, 1040 px page. The Google button is a stand-in; Google draws the real one.

## Checked
Static file in Edge at 390 and 1440 px, every screen and state in both languages: no sideways scroll, controls outside sentences at least 44 px high, no script errors, no request outside the file. Keyboard path tried on forgot password. Not checked: screen reader, contrast by tool, fonts (the file uses installed or system fonts).
