#!/bin/sh
# Runs in the container, so it uses only the tools of the image.
# The server writes to the log of the step, so that log is also the container log.
set -eu

uid="$(id -u)"
if [ "$uid" != 10001 ]; then
	echo "The container runs as uid $uid, not 10001." >&2
	exit 1
fi

# The runner starts the container in the workspace of the job, not in the WORKDIR of the image.
cd /app
export AUTH_MODE=none ORIGIN=http://localhost:3000
node build &

probe='
fetch("http://localhost:3000/healthz", { signal: AbortSignal.timeout(5000) }).then(
	async (response) => {
		console.log("/healthz:", response.status, await response.text());
		process.exit(response.ok ? 0 : 1);
	},
	(error) => {
		console.error("/healthz:", error.cause?.message ?? error.message);
		process.exit(1);
	}
);'
# shellcheck disable=SC2016 # The inner shell expands $1.
if ! timeout 60 sh -c 'until node -e "$1"; do sleep 2; done' sh "$probe"; then
	echo '/healthz did not answer within 60 seconds.' >&2
	exit 1
fi
