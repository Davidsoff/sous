#!/usr/bin/env bash
# cspell:disable
# Builds the image with BuildKit, unpacks it and starts its server in a chroot of the job.
set -uo pipefail
root="$(mktemp -d)"
buildctl build --progress=plain --frontend dockerfile.v0 --local context=. --local dockerfile=. \
	--output "type=tar,dest=$root.tar" 2>&1 | tail -n 3
echo "PROBE buildctl exit=${PIPESTATUS[0]}"
tar -xf "$root.tar" -C "$root"
find "$root/dev" "$root/proc" -maxdepth 1 -ls | head
# The job cannot make a device. A plain file replaces /dev/null.
[[ -e "$root/dev/null" ]] || install -D -m 666 /dev/null "$root/dev/null" || touch "$root/dev/null"
chmod 666 "$root/dev/null"
chmod 755 "$root"
chmod 1777 "$root/tmp"
chroot --userspec=10001:10001 "$root" /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/sous NODE_ENV=production \
	HOST=0.0.0.0 PORT=3000 AUTH_MODE="${AUTH_MODE:-none}" ORIGIN=http://localhost:3000 RECIPES_DIR=/data/recipes \
	sh -c 'cd /app && exec /usr/bin/tini -s -- node build' >/tmp/app.log 2>&1 &
pid=$!
result=failed
for _ in $(seq 1 30); do
	if curl --fail --silent http://localhost:3000/healthz; then
		result=ok
		break
	fi
	kill -0 "$pid" 2>/dev/null || break
	sleep 2
done
echo
echo "PROBE chroot AUTH_MODE=${AUTH_MODE:-none} healthz=$result"
for child in $(pgrep -P "$pid") "$pid"; do
	echo "PROBE chroot process=$(cat "/proc/$child/comm") uid=$(awk '/^Uid/ { print $2 }' "/proc/$child/status")"
done
echo 'PROBE chroot log:'
cat /tmp/app.log
kill "$pid"
wait "$pid"
echo "PROBE chroot stopped exit=$?"
