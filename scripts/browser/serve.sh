#!/usr/bin/env bash
# Usage: scripts/browser/serve.sh <port> [seed.mjs options]. Starts the server in build/ on a new seed (seed.mjs).
# Prints "<process ID> <URL> <data directory>". The server runs until you stop it: kill <process ID>.
set -euo pipefail

if (($# < 1)); then
	echo "Usage: scripts/browser/serve.sh <port> [--today YYYY-MM-DD] [--many N] [--subtract]" >&2
	exit 2
fi
port="$1"
shift
cd "$(dirname "$0")/../.."
url="http://localhost:$port"

if [[ ! -f build/index.js ]]; then
	echo "serve: there is no build. Run npm run build." >&2
	exit 1
fi
if (exec 3<>"/dev/tcp/127.0.0.1/$port") 2>/dev/null; then
	echo "serve: port $port is in use." >&2
	exit 1
fi

# If the script stops before the server is ready, it stops the server and removes the data directory.
data=''
# SC2329: the trap calls stop.
# shellcheck disable=SC2329
stop() {
	trap '' INT TERM HUP
	# The server is the only background process.
	if [[ -n "${!-}" ]]; then
		kill "$!" 2>/dev/null || true
		wait "$!" || true
	fi
	rm -rf "$data"
}
trap stop EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
trap 'exit 129' HUP

data="$(mktemp -d "${TMPDIR:-/tmp}/sous-browser-XXXXXX")"
node scripts/browser/seed.mjs "$data/recipes" "$@" >"$data/seed.json"
# product-file.mjs keeps the server off the network.
# The seed counts the days in UTC, so the server uses UTC too.
TZ=UTC GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 AUTH_MODE=none DEV_USER=alex DEV_USER_NAME='Alex Morgan' \
	SECRETS_KEY="$(node -p "crypto.randomBytes(32).toString('base64')")" SECRETS_DIR="$data/secrets" \
	RECIPES_DIR="$data/recipes" ORIGIN="$url" PORT="$port" HOST=127.0.0.1 \
	setsid nohup node --import ./scripts/browser/product-file.mjs build >"$data/server.log" 2>&1 </dev/null &
pid=$!

for _ in $(seq 100); do
	if ! kill -0 "$pid" 2>/dev/null; then
		break
	fi
	if curl --silent --fail --output /dev/null "http://127.0.0.1:$port/healthz"; then
		echo "$pid $url $data"
		trap - EXIT
		exit 0
	fi
	sleep 0.1
done
echo "serve: the server did not start. Its log:" >&2
cat "$data/server.log" >&2
exit 1
