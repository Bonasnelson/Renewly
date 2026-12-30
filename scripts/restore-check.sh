#!/usr/bin/env bash
# For the automatic checks, after the end-to-end tests: back up what they left in the temporary database,
# empty it, restore, and compare. It empties the local database, so do not run it where that data matters.
set -euo pipefail
work=$(mktemp -d)

# The database container has the client tools of the right version.
mkdir "$work/bin"
for tool in pg_dump psql; do
  printf '#!/bin/sh\nexec docker exec -i supabase_db_renewly %s "$@"\n' "$tool" > "$work/bin/$tool"
done
chmod +x "$work/bin"/*
export PATH="$work/bin:$PATH" GNUPGHOME="$work/gnupg" DB_URL=postgresql://postgres:postgres@127.0.0.1:5432/postgres
mkdir -m 700 "$GNUPGHOME"

# The key is made before the first count: the database's scheduled job adds rows now and then, so
# nothing slow stands between the count and the backup.
gpg --batch --quiet --pinentry-mode loopback --passphrase '' --quick-generate-key 'ci@example.com' default default never
gpg --armor --export > "$work/public.asc"

# Every table that holds an account's data. Left out on purpose: push_devices, push_deliveries and
# feed_links, which restore.sh empties, and app_errors and job_runs, which belong to no account.
by_user="auth.identities public.profiles public.items public.occurrences public.reminder_rules
  public.reminders public.item_events public.notifications public.deletions public.reminder_sets
  public.price_changes public.payments public.user_categories public.field_definitions
  public.field_values public.automation_rules public.rule_runs public.checklist_steps
  public.checklist_ticks public.account_events public.documents public.document_events
  private.changes"

# Counts the rows, leaving out those of one account when its id and address are given.
count() {
  local gone=${1:-00000000-0000-0000-0000-000000000000} email=${2:-} table sql
  sql="select (select 'auth.users=' || count(*) from auth.users where id <> '$gone'),
    (select 'public.allowed_emails=' || count(*) from public.allowed_emails where lower(address) <> lower('$email'))"
  for table in $by_user; do
    sql+=", (select '$table=' || count(*) from $table where user_id <> '$gone')"
  done
  psql -X -t -A -c "$sql" "$DB_URL"
}
# One account is given as deleted after the backup: the restore must remove it and nothing else.
gone=$(psql -X -t -A -c 'select u.id from auth.users u
  order by (select count(*) from public.items i where i.user_id = u.id) desc, u.id limit 1' "$DB_URL")
[ -n "$gone" ] || { echo "ERROR: no accounts to back up, so this would prove nothing."; exit 1; }
email=$(psql -X -t -A -c "select email from auth.users where id = '$gone'" "$DB_URL")
echo "$gone" > "$work/deletions.txt"
before=$(count "$gone" "$email")
[ "${before%%|*}" != "auth.users=0" ] || { echo "ERROR: one account only, so this would prove nothing."; exit 1; }

file=$(bash scripts/backup.sh "$work/public.asc" "$work")

# Without the migrations and the seed, a reset leaves the database as a new project is.
mv supabase/migrations "$work/migrations"
mv supabase/seed.sql "$work/seed.sql"
trap 'mv "$work/migrations" supabase/migrations; mv "$work/seed.sql" supabase/seed.sql' EXIT
supabase db reset

DELETIONS="$work/deletions.txt" MIGRATIONS="$work/migrations" bash scripts/restore.sh "$file"
# The restore records the deletion it has just applied. That row must be there, and is new, so it is
# checked and taken out before counting.
recorded=$(psql -X -t -A -c "select count(*) from public.deletions where user_id = '$gone'" "$DB_URL")
[ "$recorded" = 1 ] || { echo "ERROR: the deletion made after the backup was not recorded."; exit 1; }
psql -X -q -c "delete from public.deletions where user_id = '$gone'" "$DB_URL"
sweep=$(psql -X -t -A -c "select count(*) from cron.job where jobname = 'renewly-sweep-documents'" "$DB_URL")
[ "$sweep" = 0 ] || { echo "ERROR: the file sweep is on after a restore."; exit 1; }
after=$(count)
[ "$after" = "$before" ] || { echo "ERROR: rows before $before, after $after"; exit 1; }
echo "Restored rows: $after"
