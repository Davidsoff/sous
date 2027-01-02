#!/usr/bin/env bash
# cspell:disable
# Builds the image with BuildKit, unpacks it and starts its server in a chroot of the job.
set -uo pipefail
build() {
	buildctl build --progress=plain --frontend dockerfile.v0 --local context=. --local dockerfile=. --output "$1" 2>&1 | tail -n 25
	echo "PROBE buildctl $1 exit=${PIPESTATUS[0]}"
}
time build type=tar,dest=/tmp/rootfs.tar
time build type=docker,name=sous:ci,dest=/tmp/image.tar
config="$(tar -xOf /tmp/image.tar manifest.json | node -p 'JSON.parse(require("fs").readFileSync(0, "utf8"))[0].Config')"
tar -xOf /tmp/image.tar "$config" | node -p 'const c = JSON.parse(require("fs").readFileSync(0, "utf8")).config; "PROBE image-config " + JSON.stringify({ User: c.User, Entrypoint: c.Entrypoint, Cmd: c.Cmd, WorkingDir: c.WorkingDir })'
ls -l /tmp/*.tar
root=/tmp/rootfs
mkdir "$root"
tar -xf /tmp/rootfs.tar -C "$root"
[[ -c "$root/dev/null" ]] || { mkdir -p "$root/dev" && rm -f "$root/dev/null" && mknod -m 666 "$root/dev/null" c 1 3; }
[[ -c "$root/dev/urandom" ]] || mknod -m 666 "$root/dev/urandom" c 1 9
chmod 1777 "$root/tmp"
chroot --userspec=10001:10001 "$root" /usr/bin/env -i PATH=/usr/local/bin:/usr/bin:/bin HOME=/home/sous NODE_ENV=production \
	HOST=0.0.0.0 PORT=3000 AUTH_MODE=none ORIGIN=http://localhost:3000 RECIPES_DIR=/tmp/recipes \
	sh -c 'cd /app && exec /usr/bin/tini -s -- node build' >/tmp/app.log 2>&1 &
pid=$!
result=failed
for _ in $(seq 1 30); do
	if curl --fail --silent --show-error http://localhost:3000/healthz; then
		result=ok
		break
	fi
	sleep 2
done
echo
echo "PROBE chroot healthz=$result uid=$(awk '/^Uid/ { print $2 }' "/proc/$pid/status")"
cat /tmp/app.log
kill "$pid"
wait "$pid"
echo "PROBE chroot stopped exit=$?"
