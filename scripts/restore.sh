#!/usr/bin/env bash
# Restores a backup into a new, empty project: the structure from supabase/migrations/, then the data.
# Use the code that was live when the backup was made. All of it is applied, or nothing.
# Use: DB_URL=<database address> scripts/restore.sh <backup file>   (needs psql 17, gpg and the private key)
set -euo pipefail
[ -n "${DB_URL:-}" ] || { echo "Set DB_URL to the empty project's database address." >&2; exit 2; }
[ $# -eq 1 ] || { echo "Use: restore.sh <backup file>" >&2; exit 2; }
migrations="${MIGRATIONS:-$(cd "$(dirname "$0")/.." && pwd)/supabase/migrations}"

accounts=$(psql -X -t -A -c 'select count(*) from auth.users' "$DB_URL")
[ "$accounts" = 0 ] || { echo "This project already has accounts. Restore only into a new, empty project." >&2; exit 1; }

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
# Decrypted in full before the database is touched: a damaged file must not leave half a restore.
gpg --decrypt --output "$work/data.sql" "$1"
{
  for migration in "$migrations"/*.sql; do cat "$migration"; echo; done
  # Triggers and reference checks off, or loading an account would create its profile a second time.
  echo 'set session_replication_role = replica;'
  cat "$work/data.sql"
  # No message goes to an old device, and none for a reminder whose time passed. Cascades are off
  # here, so both tables are emptied by name. A calendar link replaced after the backup must not
  # work again, so the links go too.
  echo "delete from public.push_deliveries; delete from public.push_devices;"
  echo "delete from public.feed_links;"
  echo "update public.reminders set status = 'skipped' where status = 'pending' and send_at <= now();"
} > "$work/restore.sql"
psql -X -v ON_ERROR_STOP=1 --single-transaction -f - "$DB_URL" < "$work/restore.sql"
echo "Restored. Follow 'After a restore' in docs/setup.md before anyone signs in."
