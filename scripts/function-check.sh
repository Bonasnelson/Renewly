#!/usr/bin/env bash
# Fails unless the send-push function starts. It needs the temporary Supabase (supabase start).
# Called without the secret header, the function must refuse with an empty 401. One that cannot start
# answers 503, and a refusal by the gateway, which never runs the function, has a body.
# Use: bash scripts/function-check.sh [address]
set -uo pipefail
url=${1:-http://127.0.0.1:54321/functions/v1/send-push}
log=$(mktemp)
body=$(mktemp)

supabase functions serve >"$log" 2>&1 &
trap 'kill $! 2>/dev/null' EXIT

# Serving takes a while to come up, and the first call downloads the function's packages.
for _ in $(seq "${TRIES:-60}"); do
  status=$(curl -s -o "$body" -w '%{http_code}' -X POST --max-time 30 "$url")
  [[ $status == 401 && ! -s $body ]] && exit 0
  sleep "${PAUSE:-2}"
done

cat "$log"
echo "ERROR: send-push answered $status, expected 401 with no body: $(head -c 500 "$body")"
exit 1
