#!/usr/bin/env bash
# Usage: scripts/browser/run.sh review|shots|check [<output directory> [<argument>...]]. Builds Sous, starts it on a new seed,
# runs review.mjs, shots.mjs or check.mjs on it, then stops the server. The default output directory is reports/browser/<review|shots|check>.
set -euo pipefail

if [[ "${1:-}" != review && "${1:-}" != shots && "${1:-}" != check ]]; then
	echo "Usage: scripts/browser/run.sh review|shots|check [<output directory> [<argument>...]]" >&2
	exit 2
fi
tool="$1"
out="$(realpath -m "${2:-$(dirname "$0")/../../reports/browser/$tool}")"
shift "$(($# < 2 ? $# : 2))"
cd "$(dirname "$0")/../.."

step=''
starter=''
pid=''
url=''
data=''
stop() {
	trap '' INT TERM HUP
	if [[ -n "$step" ]]; then
		# The group does not exist before setsid runs.
		kill -- "-$step" 2>/dev/null || kill "$step" 2>/dev/null || true
		wait "$step" || true
	fi
	if [[ -n "$starter" ]]; then
		# serve.sh removes what it made, or it has printed the line with the server.
		kill "$starter" 2>/dev/null || true
		wait "$starter" || true
		[[ -n "$pid" ]] || read -r pid url data <&3 || true
	fi
	if [[ -n "$pid" ]]; then
		kill "$pid" 2>/dev/null || true
		while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
		rm -rf "$data"
	fi
}
trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

# Bash handles a signal only after a foreground command ends, so the command runs in the background, in its own process group.
run() {
	setsid "$@" &
	step=$!
	wait "$step"
	step=''
}

run npm run --silent build >&2
port="$(node -e 'const s = require("node:net").createServer().listen(0, () => { console.log(s.address().port); s.close(); })')"
exec 3< <(exec bash scripts/browser/serve.sh "$port")
starter=$!
read -r pid url data <&3
starter=''
run node "scripts/browser/$tool.mjs" "$url" "$out" "$@"
