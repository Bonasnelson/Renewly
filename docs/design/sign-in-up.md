# Design: sign up and sign in with email
Cycle: feature. Status: the owner picked direction B (Due card) on 2026-12-30; built. The landing page stays as it is, plus two links under the Google button. `DESIGN.md` records the result and wins where they differ. Follows `docs/specs/2026-12-30-email-password-sign-in.md`. Prototype: `sign-in-up-v2.html`. The first prototype, `sign-in-up.html`, is kept for reference: the owner asked for more creative screens with animation.

## Audit
Reuse: the Bold night tokens, type and motion ideas of the landing page (`app/[locale]/landing.css`); the Google button and its error states; `returnPath`; the landing notice text. Missing: a password field with Show, a layout for signed-out forms, texts in `messages/<language>/auth.json`.
References: none looked up. The design follows the spec, `DESIGN.md` and the current landing page.

## Problem and task
A person without a Google account has to create an account, confirm the address, sign in, and recover a lost password, without learning who else has an account.

## Landing page
It stays as it is. The build adds two buttons under the Google button: "Create an account" and "Sign in with email" (side by side, stacked when they do not fit). The header "Sign in" still jumps to the hero, and nothing else changes. The landing screen in the prototype is a simplified stand-in to show where the two buttons go.

## Three directions
All three use one form, the same texts and the same states. Only the layout, the object beside the form and its motion differ.

| | Idea | Password strength | Success |
|---|---|---|---|
| A. Tear-off calendar | A day calendar beside the form counts the fields left to fill (a strip above the form on a phone). | 10 marks under the field | The page is torn off and a tick is drawn |
| B. Due card | One playing card from the landing page. It flips between screens and straightens while you type. Two more cards lie behind it on wide screens. | 10 marks under the field | The card flips over to the tick |
| C. Reminder line | No card. A large headline, the orange band of names, and a line with one dot per step that lights as each field is filled. | 10 marks under the field | The line fills and the last dot pulses |

## Structure
- Signed-out screens: header (name, which goes home, and language), the form, a link back to the home page.
- One password field with Show, no "repeat password". `autocomplete` is email, new-password or current-password.
- The meter comes with a count in words ("4 of 10 characters"), so it does not rely on colour. It measures length only, which is the only rule.

## Flows
- Sign up, check email, open the link, press "Confirm my address", signed in. The link alone does not confirm, so a mail scanner that opens it changes nothing.
- A used or expired link: get a new one.
- Sign in, then dashboard or the `next` page (kept in the links between these screens).
- Forgot password, neutral answer, link, new password, other sessions signed out, dashboard.

## States
| Screen | States in the prototype |
|---|---|
| Sign up | default, busy, field errors, not open yet, bot check failed, too many requests, offline, something went wrong |
| Check email | after sign up, after reset |
| Sign in | default, busy, field errors, wrong email or password, bot check failed, too many requests, offline, something went wrong |
| Forgot password | default, busy, field error, bot check failed, too many requests, offline, something went wrong |
| Confirm my address | default, busy, expired or used link, too many requests, offline, something went wrong |
| New password | default, busy, field error, same as current, expired or used link, too many requests, offline, something went wrong |

Choose the state with "Next submit gives", then press the button. Typed values stay after an error, focus goes to the first wrong field or the message, a second press does nothing while busy. The Google button errors stay as they are today.

## Motion
The form moves into place but never fades or locks, and no animation adds a wait. Fields take clicks and typing from the first frame. Only the busy spinner loops. With reduced motion nothing moves, and every state still shows and reads the same (the "Reduced motion" box in the prototype previews it).

## No screen says whether an address has an account
- Sign up and forgot password answer the same way for every address. "Check your email" says "if".
- Sign in has one message for a wrong password and an unconfirmed address.
- "Not open yet" tells only that the address is not on the sign-up list.

## For the build (not verified, check in spec task 1)
- Supabase may report its email limit only when it would really send a message. Then "too many requests" would show that an account exists. The server action must give the same answer either way. The success text already says that sending is limited.
- The same applies to the per-address wait between two messages.

## Owner's choices
1. Direction: A, B, C, or a mix.
2. These screens follow the landing page (Bold night) instead of Passport. `DESIGN.md` says every screen but the landing page keeps Passport, so that rule needs the change.
3. New motion values, below.
4. Cloudflare Turnstile: the dashed box marks its place on sign up, sign in and forgot password. No script is loaded.

## New values
- Colours and type sizes: no new colour. The headline sizes are 34 to 60 px (A, B) and 32 to 104 px (C). The landing stand-in copies the current page.
- Radius: 24 px on the card in B, 20 px on the calendar in A.
- Motion, beyond the 160, 260 and 700 ms in `DESIGN.md` (same easing curve):

| Where | Value |
|---|---|
| Entrance | rise 14 px, 320 ms, 60 ms apart |
| Meter mark | 200 ms |
| Error | two 6 px nudges, 240 ms each |
| Busy spinner | 700 ms per turn |
| Success tick | drawn in 600 ms |
| A | number drops in 260 ms, page tear 500 ms |
| B | card flip 360 ms, side cards dealt in 600 ms |
| C | line fill 500 ms, dot pulse twice, 600 ms each |

## Checked
The static prototype in Edge at 390 and 1440 px, all three directions, English and French, every screen and every answer: no overflow and no blocked control in the last run. Contrast of the B card was computed: 4.5:1 or more for text, 4.85:1 for field borders. The glows and the watermark are copied from the live landing page.
