#!/usr/bin/env bash
# Runs a command in the automatic checks. If it fails, the telling lines also go on the run's page,
# which can be read without a GitHub login. Only for output that holds made-up data.
# Use: bash scripts/report.sh "<title>" <command> [arguments]
set -uo pipefail
title=$1
shift
log=$(mktemp)
"$@" 2>&1 | tee "$log" && exit 0
lines=$({ grep -aE 'ERROR|DETAIL|not ok|^# |Failed|Looks like|Result:|Error:|✘' "$log" || tail -n 30 "$log"; } |
  head -n 60 | sed 's/%/%25/g' | awk '{ printf "%s%%0A", $0 }')
echo "::error title=$title::$lines"
exit 1
