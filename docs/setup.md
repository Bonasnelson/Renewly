# Setting up the accounts

For the owner. Creates the three free accounts Renewly needs: Supabase (database and sign-in), Vercel (website) and Google Cloud (the Google sign-in button).

Steps were checked against the providers' documentation on 2026-12-29, not tried in the dashboards. **(unverified)** marks what the documentation did not state; screen labels may differ a little.

**Never put a key, password or real address in this repository.** It is public. Keep passwords in a password manager.

## Variables

The names are in `.env.example`. Copy it to `.env.local` for your computer (Git ignores that file) and enter the same names in Vercel.

| Name | What it is | Where to find it | Secret? |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Address of a Supabase project | Supabase, **Connect** button, or **Settings > API Keys** | No, the browser receives it |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Public key, starts with `sb_publishable_` | Same place | No, the browser receives it. Database rules protect the data |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Identifies Renewly to Google | Google Cloud, **Clients** (step 3) | No, the browser receives it |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Lets a browser accept Renewly's messages; push is hidden while it is empty | The same value as the `VAPID_PUBLIC_KEY` secret (section 9 below) | No, the browser receives it |
| `PRIVACY_CONTACT_EMAIL` | Contact address shown on the privacy page | An address you choose | No, visitors can read it |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | Shows the bot check on the email forms; no widget while it is empty | Cloudflare, Turnstile (section 10) | No, the browser receives it |

Renewly never needs the key that starts with `sb_secret_`, or the old `service_role` key. Do not copy either one anywhere.

## Order

1. Supabase, two projects
2. Vercel project, which gives the live address
3. Google Cloud
4. Connect Google to Supabase
5. Variables

Step 2 needs the application code to be on GitHub first.

## 1. Supabase: two projects

Create two projects at <https://supabase.com/dashboard>: one **live**, one **test** (used on your computer and for previews). The free plan's allowance is used up by these two.

For each project:

1. Choose the region **Canada (Central)**, `ca-central-1`. It [cannot be changed later](https://supabase.com/docs/guides/platform/regions).
2. Save the database password in your password manager.

Then, on the [providers page](https://supabase.com/dashboard/project/_/auth/providers) of **each** project ([settings reference](https://supabase.com/docs/guides/auth/general-configuration)):

1. **Email:** turn it off and save, until you reach section 10. It is [on by default](https://supabase.com/docs/guides/auth/passwords). (The label of the switch is unverified.)
2. **Phone:** make sure it is off. (unverified)
3. **Allow anonymous sign-ins:** off.
4. **Allow new users to sign up:** off. See step 6 for when to turn it on.

Free projects are [paused after about a week of low activity](https://supabase.com/docs/guides/platform/free-project-pausing). Restart a paused one from the dashboard.

## 2. Vercel

1. At <https://vercel.com>, create a project from the GitHub repository. Keep the framework preset **Next.js**. (The menu path is unverified.) The project name becomes part of the address, so choose it now.
2. **Settings > Functions > Function Regions:** choose [`yul1`](https://vercel.com/docs/regions) (Montreal) instead of the default `iad1`, then redeploy. The free plan allows one region ([reference](https://vercel.com/docs/functions/configuring-functions/region)); that it can be Montreal is unverified.
3. Write down the live address, `https://<project-name>-<account>.vercel.app` or the shorter one Vercel shows under **Domains**.
4. Previews need one fixed address, because Google accepts exact addresses only. Choose one branch, for example `preview`. Its address stays the same between pushes: `https://<project-name>-git-preview-<account>.vercel.app` ([reference](https://vercel.com/docs/deployments/generated-urls)). Copy the real one from Vercel, as long names are shortened.

## 3. Google Cloud

Create a project at <https://console.cloud.google.com>, then:

1. [**Branding**](https://console.developers.google.com/auth/branding) ([help](https://support.google.com/cloud/answer/15549049)): application name `Renewly`, support email, home page (the live address), privacy policy (the live address followed by `/en/privacy`), authorized domain. The privacy link is required before publishing to everyone.
2. [**Audience**](https://console.developers.google.com/auth/audience) ([help](https://support.google.com/cloud/answer/15549945)): user type **External**. Leave the status on **Testing** until the privacy page is online, and add your own address under **Test users** (unverified whether Google needs it for these scopes). Then select **Publish app**.
3. [**Data Access**](https://console.developers.google.com/auth/scopes): only `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. Anything more can require a review by Google.
4. [**Clients**](https://console.developers.google.com/auth/clients) ([help](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)): **Create client**, type **Web application**. One client serves both Supabase projects.

**Authorized JavaScript origins** (no path, no final slash):

- the live address
- the preview address
- `http://localhost`
- `http://localhost:3000`

**Authorized redirect URIs** (for the full-page version of the button):

- the live address followed by `/auth/google`
- the preview address followed by `/auth/google`
- `http://localhost:3000/auth/google`

Google has not been confirmed to accept a free `vercel.app` address. **If it refuses, stop.** Buying a domain has to be decided first (decision 8 in `docs/decisions.md`).

## 4. Connect Google to Supabase

In **both** Supabase projects, open the [Google provider](https://supabase.com/dashboard/project/_/auth/providers?provider=Google) ([guide](https://supabase.com/docs/guides/auth/social-login/auth-google)):

1. Turn it on.
2. **Client IDs:** paste the client ID from step 3.
3. **Client Secret:** leave empty, because Renewly checks Google's token and does not use the redirect through Supabase. If the form will not save without it, paste the secret into that field and nowhere else. (unverified)
4. **Skip nonce check:** leave off. It protects against a reused sign-in.

## 5. Variables

**Do not connect Vercel's Supabase integration.** It copies secret keys into Vercel that Renewly never uses. Type the variables by hand.

**On your computer:** in `.env.local`, use the **test** project's address and key.

**On Vercel**, under **Settings > Environment Variables** ([reference](https://vercel.com/docs/environment-variables)):

| Environment | Supabase address and key | Client ID and contact address |
|---|---|---|
| Production | live project | same everywhere |
| Preview | test project | same everywhere |
| Development | test project | same everywhere |

Redeploy after any change. The contact address is read when the site is built, so the privacy page shows it only after a new deploy.

## 6. Who may create an account

### Until the sign-up hook is built

Any Google account can create an account while **Allow new users to sign up** is on. Turn it on only while you sign in for the first time, then turn it off again. Existing accounts can still sign in.

### Switching the hook on (task 4)

The file `supabase/migrations/20261229000000_sign_in_and_profiles.sql` creates the profiles, the address list (`allowed_emails`) and the function that refuses other addresses. Apply it to **each** project: open **SQL Editor**, paste the whole file and run it once. Then:

1. Add your address to the list (below).
2. Open **Authentication > Hooks** ([page](https://supabase.com/dashboard/project/_/auth/hooks)), choose **Before User Created**, type **Postgres Function**, and select the function `public.refuse_unlisted_email`. This hook is [included in the free plan](https://supabase.com/docs/guides/auth/auth-hooks).
3. Turn **Allow new users to sign up** on.
4. Try an account that is **not** listed. It must be refused. If it gets in, turn sign-ups off and delete that account.

**At launch,** when anyone may register, switch this hook off in **Authentication > Hooks**. Emptying the list is not enough: an empty list refuses everyone.

### Adding a listed address

In the Supabase table editor, open `allowed_emails` and insert a row with the address, for example `person@example.com`. Capital letters do not matter once task 4 is in place. Never put the list in the repository.

### Removing someone

**Removing an address from the list does not block an account that already exists.** It can still sign in. To remove access:

1. Delete the address from `allowed_emails` first, so the account cannot be created again.
2. Open [**Authentication > Users**](https://supabase.com/dashboard/project/_/auth/users) and delete the user. This cannot be undone.

A device that is already signed in keeps working until its current access token expires ([reference](https://supabase.com/docs/guides/auth/managing-user-data)). If the person used both projects, do this in each.

## 7. Automatic checks and release

GitHub runs the checks of `.github/workflows/checks.yml` on every push: lint, types, tests, a temporary database and the end-to-end tests. The steps below are for the owner, after the first run that passes. None of them has been tried yet.

### Block a failing release

1. In Vercel: the project > **Settings** > **Deployment Checks** > **Add Checks** > **GitHub** > `checks`. Keep automatic production aliasing on. Whether the free plan offers this is not confirmed.
2. Try it with a commit that fails on purpose: the live site must not change. "Force Promote" in Vercel skips the check.

### Try a rollback once

1. In Vercel, on the production deployment: **Instant Rollback** > **Confirm**. The free plan goes back one release only.
2. Then **Manage** > select the newest release > **Confirm**. Without this, new pushes stay off the live address.

### Check that sign-up is closed

Run `node --env-file=.env.local scripts/check-signup.mjs` once for each project, the second time with a file that holds the live address and publishable key. It tries to sign up by email, phone and anonymously, and reports any account it managed to create. Once email sign-in is set up (section 10), add `--email` to the command: it then expects email sign-in on, **Confirm email** on and the CAPTCHA refusing a sign-up without its token.

## 8. Backups

`scripts/backup.sh` writes the accounts and data to one encrypted file. `scripts/restore.sh` puts it into a new, empty project: first the structure from `supabase/migrations/`, then the data. The automatic checks try both against the temporary database. **Enter no real data until you have restored a backup into an empty project yourself.**

### The key pair, once

On your computer (Git Bash): `gpg --quick-generate-key "renewly backup" default default never`, give it a passphrase, then `gpg --armor --export "renewly backup" > public.asc`. Keep the private half (`gpg --armor --export-secret-keys "renewly backup"`) offline in two places. **Without it the backups cannot be read by anyone.** The public half can only encrypt.

### The nightly job

Create a **private** repository holding `public.asc` and this file, `.github/workflows/backup.yml`. Add one secret, `DB_URL`: the live project's **session pooler** address (**Connect** > **Session pooler**), with the database password in it. Start it once by hand from the **Actions** tab. This file has not been run yet.

```yaml
name: Backup
on:
  schedule:
    - cron: "17 7 * * *"
  workflow_dispatch:
permissions:
  contents: read
jobs:
  backup:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with:
          repository: Bonasnelson/Renewly
          path: app
          persist-credentials: false
      - name: Install the PostgreSQL 17 client
        run: |
          sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
          sudo apt-get install -y postgresql-client-17
          echo /usr/lib/postgresql/17/bin >> "$GITHUB_PATH"
      - run: mkdir out && bash app/scripts/backup.sh public.asc out
        env:
          DB_URL: ${{ secrets.DB_URL }}
      # Kept 30 days and never committed.
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: backup
          path: out/*.sql.gpg
          retention-days: 30
          if-no-files-found: error
```

GitHub emails you when the job fails. Once a month, download the newest backup to your computer.

### The six-hourly job

In the same private repository, add `.github/workflows/six-hourly.yml`. It copies out the ids of deleted accounts, so that a restore misses at most six hours of them even if the old database is gone, and it fails when the reminder job is late. It uses the same `DB_URL` secret. This file has not been run yet.

```yaml
name: Six-hourly
on:
  schedule:
    - cron: "41 */6 * * *"
  workflow_dispatch:
permissions: {}
jobs:
  copy-and-check:
    runs-on: ubuntu-24.04
    steps:
      - run: psql -X -t -A -v ON_ERROR_STOP=1 -c 'select user_id from public.deletions' "$DB_URL" > deletions.txt
        env:
          DB_URL: ${{ secrets.DB_URL }}
      # Random ids only, no personal data.
      - uses: actions/upload-artifact@cf430e030ddbb5b0abf93d22962f4752f3646cd9 # v7.0.2
        with:
          name: deletions
          path: deletions.txt
          retention-days: 30
      - run: curl -fsS https://renewly-chi.vercel.app/api/health
```

### Restore

1. Create a new Supabase project (sections 1, 3 and 4). Do **not** run the migrations in it.
2. Check out the code that was live when the backup was made.
3. Accounts deleted after that backup must not come back. If the old database cannot be read, use `deletions.txt` from the newest six-hourly run. If it can, save a fresh list first: `psql -X -t -A -c 'select user_id from public.deletions' '<old address>' > deletions.txt`. It holds random ids only.
4. In Git Bash, with `psql` 17 and `gpg` installed: `DB_URL='<session pooler address>' DELETIONS=deletions.txt bash scripts/restore.sh <backup file>`. Everything is applied, or nothing. Leave `DELETIONS` out only if there is no list: then restore the newest backup, and delete by hand any account you know was deleted after it.

### After a restore

1. Set up the sign-up hook and the sign-up setting again (section 6), email sign-in (section 10), and the variables in Vercel (section 5).
2. Sign in and look at your items.
3. Set the two Vault secrets for push messages again.
4. Tell users what was lost since the backup, and to switch notifications on again: the restore removes all push devices and calendar links, and does not send reminders whose time has passed. Calendar links have to be made again in Settings.
5. The daily removal of attached files without a row is now **off**, because a removed file cannot be brought back. First look at what the restore left out, in the SQL editor:
   `select name, created_at from storage.objects o where bucket_id = 'documents' and not exists (select 1 from public.documents d where o.name = d.user_id::text || '/' || d.id::text);`
   Every file listed will be removed. A new project lists none. When nothing listed is wanted, turn the job on again:
   `select cron.schedule('renewly-sweep-documents', '37 4 * * *', $$ select private.call_sender('{"sweep": true}'::jsonb) $$);`

## 9. Push messages

Do this in the test project first, then in the live one. Never paste these values into a chat or a file in this repository.

1. Run the newest files of `supabase/migrations/` in the SQL editor, in order. If `pg_cron` or `pg_net` cannot be enabled on your plan, stop and report it.
2. Make one key pair for each project: `npx web-push@4.0.0 generate-vapid-keys`.
3. Make one long random secret for each project, for example with `openssl rand -hex 32`.
4. In Supabase, "Edge Functions" then "Secrets": add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` (`mailto:` and your contact address) and `SEND_PUSH_SECRET` (the value of step 3). In Vercel, add the same public key as `NEXT_PUBLIC_VAPID_PUBLIC_KEY` and redeploy.
5. Deploy the function: `npx supabase functions deploy send-push --project-ref <project ref>`.
6. In the SQL editor, store where the job calls it and with what:
   `select vault.create_secret('https://<project ref>.supabase.co/functions/v1/send-push', 'send_push_url');`
   `select vault.create_secret('<the value of step 3>', 'send_push_secret');`
7. After ten minutes, `https://<your site>/api/health` answers `{"status":"ok"}`. Point a free monitor at it if you want to hear when the job stops.

Nothing here has been run yet. A first real message to a phone is the test.

## 10. Email and password sign-in

Do every step in the **test** project first, then in the **live** one. Keep this order: Google sign-in works all the way through, and password sign-in never breaks in between. Labels were checked in the documentation on 2026-12-30, not tried in the dashboards.

### The mail account, once

1. Create a Gmail account used only for Renewly. Turn on [2-Step Verification](https://support.google.com/accounts/answer/185839).
2. Create an [app password](https://support.google.com/mail/answer/185833) at <https://myaccount.google.com/apppasswords>, one for each Supabase project. Save it in your password manager. Changing the account's password cancels all app passwords.

Gmail allows about 500 messages a day, may lock an account it finds suspicious, and messages may land in spam.

### Supabase, before the app has the email forms

3. [**SMTP settings**](https://supabase.com/dashboard/project/_/auth/smtp) ([guide](https://supabase.com/docs/guides/auth/auth-smtp)): turn custom SMTP on. Host `smtp.gmail.com`, port `587` ([Google](https://developers.google.com/workspace/gmail/imap/imap-smtp)), user name and sender address the new Gmail address, password the app password, sender name `Renewly`.
4. [**Email Templates**](https://supabase.com/dashboard/project/_/auth/templates). A new free project cannot change them before step 3. Replace each message and subject:

   | Template | Subject | Paste the whole file |
   |---|---|---|
   | Confirm sign up | `Renewly: confirm your address · confirmez votre adresse` | `supabase/templates/confirmation.html` |
   | Reset password | `Renewly: reset your password · réinitialisez votre mot de passe` | `supabase/templates/recovery.html` |

5. [**URL Configuration**](https://supabase.com/dashboard/project/_/auth/url-configuration): **Site URL** is the address the links in the messages open. Live project: the live address. Test project: the preview address. No final slash. The app asks for no other redirect address, so **Redirect URLs** needs no entry.
6. [**Providers**](https://supabase.com/dashboard/project/_/auth/providers), **Email**: set **Minimum password length** to `10`, turn on **Secure password change** and **Require current password when updating**, and turn **Confirm email** on **in the same save** as the Email switch, or before it. Email on without confirmation would let anyone create an account on someone else's address. The two password switches limit what someone at a signed-in browser can do by calling Supabase directly: a change then needs the current password, or a sign-in in the last 24 hours. A session that began with an emailed link does not need the current password, so password reset keeps working. (Labels and behaviour read in Supabase's source, not tried.)
7. [**Rate Limits**](https://supabase.com/dashboard/project/_/auth/rate-limits): with custom SMTP the limit on **sending emails** is 30 an hour, for all users together. Leave it (Gmail's daily limit is lower than a higher figure would allow), and leave **Minimum interval per user**. The limits counted per address are raised in step 14.
8. Keep **Bot and Abuse Protection** off for now.

### Turnstile, then the release, then CAPTCHA

9. In Cloudflare, **Turnstile** > **Add widget** ([guide](https://developers.cloudflare.com/turnstile/get-started/widget-management/dashboard/)): name `Renewly`, mode **Managed**. Under **Hostname management** add the live and preview host names, and `localhost` if you use the forms on your computer. Copy the site key and the secret key.
10. Set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` to the site key in Vercel for **Production**, **Preview** and **Development**, and in `.env.local`.
11. Release the version with the email forms (or redeploy: the key is read at build time). Check that the widget shows on the sign-up, sign-in and forgot-password screens. Supabase ignores its answer while CAPTCHA is off.
12. Only now, [**Bot and Abuse Protection**](https://supabase.com/dashboard/project/_/auth/protection): **Enable CAPTCHA protection**, choose **Cloudflare Turnstile**, paste the **Secret key**, **Save**. Turning it on before step 11 stops every password sign-in. It does not affect Google sign-in. The secret key goes nowhere else.
13. **Check** with a real address on a phone: sign up, open the link, confirm, sign in, sign out, reset the password, sign in again. Then sign in with Google. If password sign-in fails with the widget on screen, turn CAPTCHA off and report it. Then run `node --env-file=.env.local scripts/check-signup.mjs --email` (section 7).
14. Only after step 12, [**Rate Limits**](https://supabase.com/dashboard/project/_/auth/rate-limits) ([guide](https://supabase.com/docs/guides/auth/rate-limits)). The app's server calls Supabase for everyone, so a limit counted per IP address is shared by the people that server is answering. When one is used up, everyone is told to wait. Suggested values, not measured on this app; each is a number of requests in 5 minutes:

    | Setting | Default | Suggested | Used by |
    |---|---|---|---|
    | Rate limit for sign-ins (PKCE flow, passwords, ID token) and token refreshes | 150 | 600 | Password and Google sign-in, and keeping people signed in |
    | Rate limit for sign-ups (email/phone), sign-ins (OTP, magic link), recovery, resends and user updates | 30 | 150 | Sign-up, "Forgot password", setting a password |
    | Rate limit for token verifications | 30 | 100 | Opening a confirmation or reset link |

    Two things to know first. A higher limit is also higher for one outside address that calls Supabase directly: CAPTCHA guards sign-up, password sign-in and reset, but not link checks or token refreshes, so raise no further than the traffic needs. And Supabase lets about 30 requests arrive at once whatever the rate, so a sudden crowd can still be told to wait. **Enable IP address forwarding** stays off: it needs a secret key in the app's requests, which the app does not send.

A version released without the site key, to any project that has CAPTCHA on, cannot sign in by password. Switch CAPTCHA off first when you go back to an older release.

The sign-up hook of section 6 applies to email addresses too: while it is on, only listed addresses can create an account.

None of this has been tried on a real project.

## Release 1.1 and 2.0

For a project that holds the first version, or only part of it. The 1.1 and 2.0 files need no new variable or secret. Do all of it in the **test** project first, then in the live one.

**Order matters.** The new app needs the new database, while the first version's app keeps working on it. So the database goes first. If Vercel publishes `main` by itself, the new app may be live already: its screens fail until step 3 is done.

1. **Before.** On GitHub, open the newest `checks` run for the code you release and see that "Database tests" passed. If the project holds real data, make a backup (section 8).
2. **Know the way back.** The files have no undo script. **Instant Rollback** in Vercel returns the old app, which should work on the new database (not tried). To get the old database back, restore the backup into a new project (section 8), which loses what was entered since.
3. **Database.** First find out which files have run. Paste this into the SQL editor. It only reads, and lists every file of `supabase/migrations/` as `ran` or `MISSING`. It looks for one thing that each file creates, so it cannot tell that a file stopped half-way.

   ```sql
   select file, case when ran then 'ran' else 'MISSING' end as state
   from (values
     ('20261229000000_sign_in_and_profiles', to_regclass('public.profiles') is not null),
     ('20261230000000_items_and_history', to_regclass('public.items') is not null),
     ('20261231000000_reminders_and_delivery', to_regclass('public.notifications') is not null),
     ('20270101000000_calendar_and_feed', to_regclass('public.feed_links') is not null),
     ('20270102000000_dashboard_and_analytics', to_regprocedure('private.yearly_factor(text,integer)') is not null),
     ('20270103000000_leaving_and_onboarding', to_regclass('public.deletions') is not null),
     ('20270104000000_kept_dates', to_regprocedure('private.kept_dates(uuid,date)') is not null),
     ('20270105000000_item_terms_and_states', exists (select from pg_attribute where attrelid = to_regclass('public.items') and attname = 'notice_days')),
     ('20270106000000_import_and_bulk', to_regprocedure('public.import_items(jsonb)') is not null),
     ('20270107000000_reminder_sets', to_regclass('public.reminder_sets') is not null),
     ('20270108000000_prices_payments_providers', to_regclass('public.price_changes') is not null),
     ('20270109000000_risk_categories_fields', to_regclass('public.user_categories') is not null),
     ('20270110000000_rules_and_checklists', to_regclass('public.automation_rules') is not null),
     ('20270111000000_account_activity', to_regclass('public.account_events') is not null),
     ('20270112000000_dashboard_card_names', exists (select from pg_constraint where conname = 'profiles_dashboard_cards_check' and strpos(pg_get_constraintdef(oid), 'A-Z') > 0)),
     ('20270113000000_attachments', to_regclass('public.documents') is not null),
     ('20270114000000_sign_out_log_limit', exists (select from pg_proc where oid = to_regprocedure('public.sign_out_everywhere()') and strpos(prosrc, 'interval') > 0)),
     ('20270115000000_reminder_moves', to_regprocedure('private.free_moved_reminders()') is not null),
     ('20270116000000_undo_keeps_terms', to_regprocedure('private.restore_terms()') is not null),
     ('20270117000000_unconfirmed_accounts', to_regprocedure('private.forget_unconfirmed()') is not null)
   ) as markers (file, ran)
   order by file;
   ```

   Then run each `MISSING` file in the SQL editor, the whole file, once, oldest first. If one fails, stop and report it; do not run the next. If a `MISSING` file is older than one that `ran`, stop and report that too: an older file can undo a newer one.

   **Do not use `supabase db push`** on a database whose files were run in the SQL editor. The command keeps its own record of what ran, which the editor does not write, so it would try to run those files again.

   Of `20261230` to `20270104`, only `20261231` needs other setup too: section 9, steps 2 to 7. `20261230` and `20270101` to `20270104` need none. If `20261229` was missing, also switch the sign-up hook on (section 6).

   What the newer files do:

   | File, starting with | Adds | On data that is there |
   |---|---|---|
   | `20270105` | Item terms and states | Locks items, dates and history for a moment. Changes no row |
   | `20270106` | Import and bulk changes | Functions only |
   | `20270107` | Reminder sets | New table only |
   | `20270108` | Prices and payments, one new scheduled job | Locks items and notifications. Writes one starting price for each item with a cost |
   | `20270109` | Risk level, own categories and fields | Locks items and profiles. Writes no row |
   | `20270110` | Rules and checklists | New tables; replaces part of the reminder job |
   | `20270111` | Account activity, one new scheduled job | Adds triggers on sign-ins, calendar links and push devices |
   | `20270112` | Widens the check on the dashboard card names | Locks profiles for a moment. Changes no row |
   | `20270113` | Attached files: a private storage bucket, two tables, two new scheduled jobs | New tables only. Changes no row |
   | `20270114` | Signing out everywhere is logged once a minute at most | A function only |
   | `20270115` | A moved reminder comes back for a new date; a sent one is not repeated | Two triggers and a function. Changes no row |
   | `20270116` | Undo brings back an introductory price and a pending cancellation | One column and two triggers. Changes no row |
   | `20270117` | Unconfirmed accounts are deleted after 7 days, one new scheduled job | Changes no row when run. From the next night, the job deletes every account never confirmed for 7 days, including ones already there |

   No file deletes a row, a table or a column when it is run. Value checks and functions that are dropped are created again in the same file. From then on, scheduled jobs remove account activity and rule history older than 12 months, and accounts whose address was not confirmed within 7 days of the last message sent for them. Only a backup brings those back.

4. **Check** in the SQL editor:
   - `select jobname from cron.job where jobname like 'renewly-%';` lists seven jobs, among them `renewly-forget-unconfirmed`, `renewly-intro-prices`, `renewly-forget-account-events` and `renewly-sweep-documents`.
   - `select (select count(*) from public.items where cost is not null), (select count(distinct item_id) from public.price_changes);` gives the same number twice, if run right after step 3.
5. **Push function.** `npx supabase functions deploy send-push --project-ref <project ref>`. Its texts changed, and it now sends one message for several reminders.
6. **App.** Release the code (section 7). Then `https://<your site>/api/health` answers `{"status":"ok"}`, an item can be added and edited, a test message from Settings reaches your phone, and **Settings > Account activity** shows your next sign-in.

7. **Attached files.** Step 3 runs `20270113` and step 5 gives the push function its daily clean-up of files, which needs the two vault secrets of section 9, step 6. Before anyone uses it, check on the live project, with a made-up file:
   - the headers Supabase sends with a stored file (open its download link and look at them in the browser's developer tools);
   - that the bucket refuses a file over 4 MB and a file of another type;
   - that a download link stops working after 60 seconds.

   `https://<your site>/api/health` then also shows `"storage":"ok"`, or `"full"` when the space for files is used up. Stored files are **not** in the backups of section 8: after a restore they are shown as missing.

None of this has been tried on a real project.

## After the push: what is left to do

For the owner, in this order. A step is done when its check holds.

1. **Database password.** In Supabase, reset the live project's database password, in the project's database settings (label unverified). Do the same in the test project if its password was ever written anywhere but your password manager. Save the new one there. The app does not use it. **Check:** `https://<your site>/api/health` still answers with `"status":"ok"`. Step 6 proves the new password.
2. **Database files.** "Release 1.1 and 2.0" above, steps 1 to 3. They run `20270113` to `20270117`, and in the test project every older file it lacks. **Check:** the query of step 3 shows no `MISSING`.
3. **Push function.** Step 5 there. **Check:** the command ends without an error, and `select name from vault.secrets;` lists `send_push_url` and `send_push_secret` (if not: section 9, step 6).
4. **Variables in Vercel** (section 5). Set `PRIVACY_CONTACT_EMAIL`. Keep `NEXT_PUBLIC_VAPID_PUBLIC_KEY` (section 9, step 4). If Vercel's Supabase integration is connected, disconnect it, and remove every variable that is not in the table under "Variables". Disconnecting may also remove variables it added (unverified), so look at them again before you redeploy. **Check:** after the redeploy, `/en/privacy` shows the contact address, sign-in works and Settings offers notifications.
5. **Checks.** "Release 1.1 and 2.0", steps 4, 6 and 7. On a phone, turn on notifications in Settings and send a test. **Check:** seven jobs are listed, `/api/health` answers `{"status":"ok","storage":"ok"}`, the message arrives and the three file checks hold.
6. **Backups** (section 8): the key pair, both jobs with the new password in `DB_URL`, and one restore into an empty project. **Check:** both jobs pass when started by hand, and the restored copy holds your items. The privacy page says that GitHub stores encrypted backups. Until this step holds, that is not true: finish it, or change the text in `messages/en/privacy.json` and `messages/fr/privacy.json`.
