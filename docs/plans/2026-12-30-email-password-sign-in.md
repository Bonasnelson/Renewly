# Plan: sign up and sign in with email and password

Spec: `docs/specs/2026-12-30-email-password-sign-in.md` (approved 2026-12-30, with Turnstile). Design: `docs/design/sign-in-up.md`.

## Facts checked (2026-12-30, Supabase Auth source and docs)
- CAPTCHA covers sign-up, password sign-in, recovery and resend. It does not cover the Google (`id_token`) or refresh grants, `verify` or `updateUser`.
- With confirmation on, sign-up for a taken address answers like a new one.
- The emailed link must not verify when opened: mail scanners would use up the token.
- Calls come from the app's server, so Supabase's per-network limits are shared by all users.

## Tasks
- [x] A. Server side (supervisor): `lib/auth/email.ts`, `app/auth/email/actions.ts`, `app/auth/confirm/route.ts`, `tests/unit/email-auth.test.ts`. Verify: `npm test -- tests/unit/email-auth.test.ts`, `npm run typecheck`, `npm run lint`.
      Done: npm test -> all passed; typecheck and lint clean. The pages `/confirm` and `/reset-password` that the link leads to come with task D.
- [x] B. Email templates (coder 2): `supabase/templates/`. Done: read through; links carry `token_hash`, `type` and `lang`, no external references.
- [x] C. Settings and owner guide (coder 2): `supabase/config.toml`, `.env.example`, `docs/setup.md`. Verify: database job in CI after a push.
      Done: read through and committed. The CI database job has not run it yet (needs a push).
- [x] D. Screens, texts, landing links, Turnstile widget and content security policy, EN and FR, with browser and accessibility tests. Waits for the owner's choice of look. Verify: `npm run test:e2e`.
  Done: npx playwright test (scratch config with a longer build and test timeout for this machine) -> 114 passed; npm test -> 450 passed; typecheck passed; eslint on the changed files passed.
- [x] E. Flows that assume Google, privacy page, decision record. Verify: `npm test`.
  Done: npm test -> 427 passed; npm run test:scripts -> 18 passed.
- [ ] F. Security review of the whole change, then full checks.

## Review focus
Unconfirmed or taken address reveals nothing; a reused or expired link; reset without a fresh emailed link; `next` pointing outside the app; Google sign-in still works with the bot check on.
