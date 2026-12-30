#!/usr/bin/env bash
# Writes one encrypted copy of the accounts and data. The structure is not in it: supabase/migrations/ holds that.
# Use: DB_URL=<database address> scripts/backup.sh <public key file> <folder>   (needs pg_dump 17 and gpg)
set -euo pipefail
[ -n "${DB_URL:-}" ] || { echo "Set DB_URL to the project's database address." >&2; exit 2; }
[ $# -eq 2 ] || { echo "Use: backup.sh <public key file> <folder>" >&2; exit 2; }

file="$2/renewly-$(date -u +%Y%m%dT%H%M%SZ).sql.gpg"
[ ! -e "$file" ] || { echo "$file is already there." >&2; exit 1; }

# Straight into gpg: an unencrypted copy never reaches the disk.
pg_dump --data-only --table=auth.users --table=auth.identities --table='public.*' --table='private.*' "$DB_URL" |
  gpg --batch --recipient-file "$1" --encrypt --output "$file" ||
  { rm -f "$file"; echo "The backup failed." >&2; exit 1; }
echo "$file"
