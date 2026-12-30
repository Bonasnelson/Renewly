#!/usr/bin/env bash
# backup.sh and restore.sh with the real gpg and stand-ins for pg_dump and psql. Run: bash scripts/backup.test.sh
set -uo pipefail
scripts=$(cd "$(dirname "$0")" && pwd)
t=$(mktemp -d)
export GNUPGHOME="$t/gnupg"
trap 'gpgconf --kill gpg-agent 2>/dev/null; rm -rf "$t"' EXIT
mkdir "$GNUPGHOME"
chmod 700 "$GNUPGHOME" 2>/dev/null # gpg wants it private; Windows may refuse
mkdir "$t/bin" "$t/out" "$t/migrations"
gpg --batch --quiet --pinentry-mode loopback --passphrase '' --quick-generate-key 'test@example.com' default default never 2>/dev/null
gpg --armor --export > "$t/public.asc"

cat > "$t/bin/pg_dump" <<'STUB'
#!/usr/bin/env bash
echo "COPY public.items (name) FROM stdin; -- made-up lease"
[ -z "${DUMP_FAILS:-}" ]
STUB
cat > "$t/bin/psql" <<'STUB'
#!/usr/bin/env bash
case "$*" in
  *'count(*)'*) echo "${ACCOUNTS:-0}" ;;
  *) cat > "$RECEIVED" ;;
esac
STUB
chmod +x "$t/bin/pg_dump" "$t/bin/psql"
export PATH="$t/bin:$PATH" DB_URL=made-up RECEIVED="$t/received.sql" MIGRATIONS="$t/migrations"
printf -- '-- first' > "$MIGRATIONS/1.sql"
printf 'create table second ();\n' > "$MIGRATIONS/2.sql"

failures=0
check() { # check "what should hold" command...
  local what=$1; shift
  if "$@" >/dev/null 2>&1; then echo "ok - $what"; else echo "not ok - $what"; failures=$((failures + 1)); fi
}
refused() { ! "$@"; }

file=$(bash "$scripts/backup.sh" "$t/public.asc" "$t/out")
check "a backup file is written" test -s "$file"
check "it is not readable without the key" refused grep -a 'made-up lease' "$file"

check "a failed dump reports failure" refused env DUMP_FAILS=1 bash "$scripts/backup.sh" "$t/public.asc" "$t"
check "a failed dump leaves no file" refused ls "$t"/renewly-*

check "a restore runs" bash "$scripts/restore.sh" "$file"
# Both migrations in order, each on its own lines, then triggers off, then the data.
printf -- '-- first\ncreate table second ();\n\nset session_replication_role = replica;\nCOPY public.items (name) FROM stdin; -- made-up lease\ndelete from public.push_deliveries; delete from public.push_devices;\ndelete from public.feed_links;\nselect cron.unschedule(jobid) from cron.job where jobname = '\''renewly-sweep-documents'\'';\nupdate public.reminders set status = '\''skipped'\'' where status = '\''pending'\'' and send_at <= now();\nset session_replication_role = origin;\ndelete from public.allowed_emails a using auth.users u, public.deletions d where u.id = d.user_id and lower(a.address) = lower(u.email);\ndelete from auth.users u using public.deletions d where u.id = d.user_id;\n' > "$t/expected.sql"
check "the database receives structure, data, then the clean-up" diff "$t/expected.sql" "$RECEIVED"

id=00000000-0000-4000-8000-00000000000a
printf '%s\r\n\r\n' "$id" > "$t/deletions.txt"
check "a restore with later deletions runs" env DELETIONS="$t/deletions.txt" bash "$scripts/restore.sh" "$file"
check "each is recorded again" grep -Fx "insert into public.deletions (user_id) values ('$id') on conflict do nothing;" "$RECEIVED"
rm "$RECEIVED"
printf "%s\n'; drop table public.items; --\n" "$id" > "$t/deletions.txt"
check "a list with anything but ids is refused" refused env DELETIONS="$t/deletions.txt" bash "$scripts/restore.sh" "$file"
check "a missing list is refused" refused env DELETIONS="$t/none.txt" bash "$scripts/restore.sh" "$file"
check "and nothing is sent to the database" test ! -e "$RECEIVED"

check "a project with accounts is refused" refused env ACCOUNTS=1 bash "$scripts/restore.sh" "$file"
check "and nothing is sent to it" test ! -e "$RECEIVED"
head -c 100 "$file" > "$t/damaged.gpg"
check "a damaged backup is refused" refused bash "$scripts/restore.sh" "$t/damaged.gpg"
check "and nothing is sent to the database" test ! -e "$RECEIVED"

[ "$failures" -eq 0 ] || { echo "$failures failed"; exit 1; }
