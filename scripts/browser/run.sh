#!/usr/bin/env bash
# Usage: scripts/browser/run.sh review|shots [<output directory> [<argument>...]]. Builds Sous, starts it on a new seed,
# runs review.mjs or shots.mjs on it, then stops the server. The default output directory is reports/browser/<review|shots>.
set -euo pipefail

if [[ "${1:-}" != review && "${1:-}" != shots ]]; then
	echo "Usage: scripts/browser/run.sh review|shots [<output directory> [<argument>...]]" >&2
	exit 2
fi
tool="$1"
out="$(realpath -m "${2:-$(dirname "$0")/../../reports/browser/$tool}")"
shift "$(($# < 2 ? $# : 2))"
cd "$(dirname "$0")/../.."

npm run --silent build >&2
port="$(node -e 'const s = require("node:net").createServer().listen(0, () => { console.log(s.address().port); s.close(); })')"
server="$(bash scripts/browser/serve.sh "$port")"
read -r pid url data <<<"$server"
stop() {
	kill "$pid" 2>/dev/null || true
	while kill -0 "$pid" 2>/dev/null; do sleep 0.1; done
	rm -rf "$data"
}
trap stop EXIT
node "scripts/browser/$tool.mjs" "$url" "$out" "$@"
