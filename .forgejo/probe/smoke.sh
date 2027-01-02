#!/bin/sh
# cspell:disable
# Runs in the image: starts the server with the command of the image and waits for /healthz.
echo "PROBE smoke uid=$(id -u) pwd=$(pwd) HOME=${HOME:-} in $(cat /etc/hostname)"
cd /app || exit 1
export HOME=/home/sous AUTH_MODE="${AUTH_MODE:-none}" ORIGIN=http://localhost:3000 RECIPES_DIR=/tmp/recipes
/usr/bin/tini -s -- node build &
pid=$!
result=1
for _ in $(seq 1 30); do
	if node -e 'fetch("http://localhost:3000/healthz").then(async (r) => { console.log("PROBE smoke healthz", r.status, await r.text()); process.exit(r.ok ? 0 : 1) }, () => process.exit(1))'; then
		result=0
		break
	fi
	sleep 2
done
# Time for a process of the job to reach the server.
sleep 3
kill "$pid"
wait "$pid"
echo "PROBE smoke result=$result"
exit "$result"
