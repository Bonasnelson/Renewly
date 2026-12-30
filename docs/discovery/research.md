# Research and technical direction

Status: Gate 3 approved 2026-12-29. Sources read 2026-12-29. "Page" means the official page was read; "summary" means only a search summary was seen. Nothing here has been tried in practice yet.

## Question
Can Renewly 1.0 run as a free public product at $0 with no domain, and on which stack?

**Answer:** yes, on Next.js, Supabase and Vercel, with one condition that only a real test can settle: Google must accept the free hosting address for sign-in. If it does not, the fix is a domain, not a redesign.

## Is it worth building?
Similar apps exist, so the idea is proven but not unique. These are the developers' own store descriptions (summary):

| App | Free limit | French |
|---|---|---|
| [Renio](https://apps.apple.com/us/app/id6761680705) | 5 items | Yes |
| [DueTick](https://apps.apple.com/app/id6813645719) | 5 deadlines | Yes |
| [Renewal Radar](https://apps.apple.com/us/app/-/id6757608008) | 10 records | Not stated |
| [Expirify](https://apps.apple.com/ca/app/expirify/id6761483717) | Not stated | Not stated |

All four are phone apps. What Renewly can offer instead: no item limit, any device with a browser, a history of what was done, and moving a reminder without touching the due date. For someone with five items, an existing app or a calendar is enough.

## Findings
| Topic | Finding | Effect on Renewly |
|---|---|---|
| Google sign-in, who can use it | A published app is open to any Google account. The 100-user cap and the warning screen are tied to sensitive scopes, which Renewly does not request ([audience](https://support.google.com/cloud/answer/15549945?hl=en), [unverified apps](https://support.google.com/cloud/answer/7454865?hl=en); pages) | No user cap expected |
| Google sign-in, brand | Until the brand is verified, people see the domain instead of the name and logo ([branding](https://support.google.com/cloud/answer/15549049?hl=en); page) | Sign-in would show the hosting address |
| Google sign-in, rules | Google's pages disagree. One treats verification as needed only to show the name and logo; [another](https://developers.google.com/identity/verification/authentication-policy-compliance) says sign-in apps "must" submit, using domains you own (pages). None mentions `vercel.app`. Developers report both success and refusal (summary) | **Unresolved. Largest risk to "no domain"** |
| Google button | Supabase accepts a token from Google's own button, configured with the app's address ([guide](https://supabase.com/docs/guides/auth/social-login/auth-google); page). The guide does not say outright that this avoids showing `supabase.co` | Use the button, not the redirect through Supabase; confirm in the test |
| Supabase free plan | 500 MB, 50,000 monthly users, 5 GB transfer, no backups, paused after a week of low activity ([pricing](https://supabase.com/pricing), [pausing](https://supabase.com/docs/guides/platform/free-project-pausing); pages) | Enough for launch; we must make our own backups. Whether the reminder job alone counts as activity is not stated |
| Scheduled jobs | Supabase Cron runs from every second to yearly ([page](https://supabase.com/docs/guides/cron)); its free-plan status is not stated. Vercel's free plan allows [once a day](https://vercel.com/docs/cron-jobs/usage-and-pricing) (page) | Run reminders from Supabase, not Vercel |
| Location | The database can be in Canada, `ca-central-1`, and [cannot be moved later](https://supabase.com/docs/guides/platform/regions). Vercel has a [Montreal region](https://vercel.com/docs/regions); that the free plan can select it is inferred (pages) | Choose Canada when creating both |
| Vercel free plan | "Personal or non-commercial use" only; may pause or remove a project ([terms](https://vercel.com/legal/terms); page). Donations and ads are not defined | No payments, ads or donations while on it |
| Push on iPhone | Works from iOS 16.4 for apps added to the home screen, without an Apple membership ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/); summary) | Decision 6 stands; needs a test on a real iPhone |
| Calendar feed | No official refresh time. Third parties report up to 12 to 24 hours for Google, and alerts dropped by Google and Outlook ([example](https://usecarly.com/blog/google-calendar-ics-refresh-rate/); summary) | The feed is for viewing dates. **It is not a dependable reminder** |
| FullCalendar | Version 7.2.0, 2026-12-16. Standard packages are [MIT](https://fullcalendar.io/license); premium covers timeline and resource views, which 1.0 does not need. Touch needs a [tap and hold](https://fullcalendar.io/docs/touch). Moving events by keyboard is not documented (pages) | Free to use; the date picker is the keyboard way to move a reminder |
| Security tests without Docker | Supabase's local tools need a [container runtime](https://supabase.com/docs/guides/local-development) on Windows (page). GitHub's runners can start the database, as the [backup guide](https://supabase.com/docs/guides/deployment/ci/backups) does | Run data isolation tests on GitHub Actions; nothing to install here |

## Stack comparison
| | A. Next.js + Supabase + Vercel | B. Next.js + Cloudflare Workers + D1 | C. Firebase |
|---|---|---|---|
| Data isolation between users | Enforced by the database itself (row level security) | Only by our own code | Rules language |
| Fit with dated, related records | Strong (Postgres) | Good (SQLite) | Weak (documents) |
| Sign-in | Built in | We build or add it | Built in |
| Backups on the free plan | None; we make them | [7-day restore](https://developers.cloudflare.com/d1/reference/time-travel/) | Not checked |
| Frequent reminder job | Yes | Yes, but [10 ms of processing per run](https://developers.cloudflare.com/workers/platform/limits/), tight for encrypting push messages | Deploying functions [needs a billing account](https://firebase.google.com/docs/functions/get-started) |
| Data stored in Canada | Yes | [Cannot be guaranteed](https://developers.cloudflare.com/d1/configuration/data-location/) | Not checked |
| Main weakness | Backups and pausing | More security code of our own | Not strictly $0 |

**Recommendation: A.** The database keeps each user's data apart even if a page has a bug, and the data can stay in Canada. Confidence: high on fit, medium on staying at $0 without a domain.

- **Trade-off:** we own the backups, and depend on two free plans that can change.
- **What would change it:** Vercel refusing the use. The data stays in standard Postgres, and Next.js can move to [Cloudflare](https://opennext.js.org/cloudflare).
- **Libraries, versions pinned in phase 1:** TypeScript, Tailwind, shadcn/ui, FullCalendar standard, Zod, date-fns, Playwright. React Hook Form and Recharts only when a form or chart needs them.
- **Not needed:** a separate API server, queue, cache or paid monitoring.

## Data and privacy
- **Stored:** Google name and email, items, dates, amounts, notes, reminders, push subscriptions. No identity numbers (decision 5).
- **Access:** only the owner of a record, enforced in the database. The calendar link is random, secret and revocable. Push messages show no amount or note.
- **Deletion:** deleting an account removes live data at once. Backup copies expire within 30 days, and the privacy policy says so.
- **Backup:** each night, an encrypted copy kept for 30 days by a **separate private** GitHub repository. Never committed to Git: Supabase warns that committed copies stay in history. A restore is tested before launch and then every three months. At most one day of data can be lost. GitHub's free allowance for this is not checked yet.
- **Outside Canada:** backups on GitHub, Google sign-in, push services and part of the hosting may handle data abroad. The privacy policy must say so.

**Law (not legal advice):**
- Canada's PIPEDA covers personal information used in a [commercial activity](https://www.priv.gc.ca/en/privacy-topics/privacy-laws-in-canada/the-personal-information-protection-and-electronic-documents-act-pipeda/pipeda_brief/) (page). A free app with no revenue may fall outside it.
- Quebec's law covers an "organized economic activity", which [need not be commercial](https://www.bclplaw.com/en-US/insights/quebec-law-no-25-a-little-known-privacy-law-with-a-big-reach.html) (summary). Whether it covers a free app run by one person is unresolved. The statute's own page could not be opened.
- **Proposal: design as if Quebec's law applies.** Its [regulator](https://www.cai.gouv.qc.ca/protection-renseignements-personnels/sujets-et-domaines-dinteret/principaux-changements-loi-25) (page) asks for a clear privacy policy, the most private settings by default, a privacy impact assessment before building and before sending data outside Quebec, a record of incidents, and **the published title and contact details of the person responsible**.
- Before public launch, ask a Quebec privacy lawyer or the regulator whether the law applies.

## Pre-mortem
"It is a year later and Renewly failed. Why?"

| Risk | Likelihood | Impact | Prevent | If it happens |
|---|---|---|---|---|
| Google refuses the free address | Medium | High | Test it first in phase 1, before other features | Buy a domain |
| Reminders do not reach people: push refused, feed slow, no email | High | High | Ask for push when the first reminder is set, send a test, show clearly when no channel works | Buy a domain and add email sooner |
| People stop after a few items | High | High | Quick add with templates; watch 3 to 5 people add 5 items | Bring CSV import forward |
| Existing apps are good enough | Medium | High | Stay on no limits, history and easy rescheduling | Keep it as a personal tool |
| Data lost or project paused | Low | High | Nightly backup, tested restore, daily health check | Restore, tell users |
| One user sees another's data | Low | Very high | Database rules, isolation tests on every change | Shut off access, record it, notify |
| A free plan changes or is exceeded | Medium | Medium | Standard Postgres, usage checked monthly | Move host or pay |
| Nobody to maintain it | Medium | Medium | Few services, automatic checks | Announce closure, offer export |

## What this changed
- The calendar feed is described as a view of dates; push and the app carry the reminders.
- Google's own button replaces the redirect through Supabase.
- The first phase starts with a deployed sign-in test.
- Backups live outside the main repository.

## Still to check
| Check | When | Result that means yes |
|---|---|---|
| Google sign-in from the free address, with an account outside the project | First task of phase 1 | It signs in, with no warning screen |
| Sign-in and push inside the installed app on a real iPhone | Phase 1 for sign-in, reminders phase for push | Both work |
| Database rules tested on GitHub Actions | Phase 1 | A deliberately broken rule fails the check |
| Backup restored into an empty database; GitHub's free allowance | Before any real user | Record counts match |
| Feed refresh and alerts in Google, Apple and Outlook | Feed phase | Observed times written in the help text |
| Whether Quebec's law applies | Before public launch | Written answer |
