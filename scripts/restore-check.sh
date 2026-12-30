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

count() {
  psql -X -t -A -c 'select (select count(*) from auth.users), (select count(*) from auth.identities),
    (select count(*) from public.profiles), (select count(*) from public.items),
    (select count(*) from public.occurrences), (select count(*) from public.item_events)' "$DB_URL"
}
before=$(count)
[ "${before%%|*}" -gt 0 ] || { echo "ERROR: no accounts to back up, so this would prove nothing."; exit 1; }

gpg --batch --quiet --pinentry-mode loopback --passphrase '' --quick-generate-key 'ci@example.com' default default never
gpg --armor --export > "$work/public.asc"
file=$(bash scripts/backup.sh "$work/public.asc" "$work")

# Without the migrations and the seed, a reset leaves the database as a new project is.
mv supabase/migrations "$work/migrations"
mv supabase/seed.sql "$work/seed.sql"
trap 'mv "$work/migrations" supabase/migrations; mv "$work/seed.sql" supabase/seed.sql' EXIT
supabase db reset

MIGRATIONS="$work/migrations" bash scripts/restore.sh "$file"
after=$(count)
[ "$after" = "$before" ] || { echo "ERROR: rows before $before, after $after"; exit 1; }
echo "Restored rows: $after"
