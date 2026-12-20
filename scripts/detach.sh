#!/usr/bin/env bash
# Starts the command in a new session with nohup, so it continues when the shell or the agent that started it stops.
# The log file gets the output of the command, then the last line "exit code: <n>". The script prints the process ID.
set -euo pipefail

if (($# < 3)) || [[ "$2" != '--' ]]; then
	echo "Usage: scripts/detach.sh <log file> -- <command> [<argument>...]" >&2
	exit 2
fi
log="$1"
shift 2

# Empty the log file. If the script cannot write the log file, it stops here, before it starts the command.
: >"$log"
# The script runs without job control, so setsid does not fork and $! is the process ID of the command shell.
# SC2016: the inner bash expands the script in single quotes. SC2094: both writers only append to the log file.
# shellcheck disable=SC2016,SC2094
setsid nohup bash -c '"${@:2}"; printf "exit code: %d\n" "$?" >>"$1"' detach "$log" "$@" >>"$log" 2>&1 </dev/null &
echo "$!"
