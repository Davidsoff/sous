#!/usr/bin/env bash
# cspell:disable
# Shows if process 1 removes an orphan that ended. scripts/browser/run.sh waits for such a process.
set -uo pipefail
echo "PROBE pid1=$(tr '\0' ' ' </proc/1/cmdline)"
pid="$(bash -c 'sleep 1 >/dev/null 2>&1 & echo $!')"
sleep 3
if kill -0 "$pid" 2>/dev/null; then
	echo "PROBE orphan=not-removed state=$(cut -d' ' -f3 "/proc/$pid/stat")"
else
	echo 'PROBE orphan=removed'
fi
