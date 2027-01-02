#!/usr/bin/env bash
# cspell:disable
# Prints the facts of the job container. Prints the names of variables, never the values.
set -uo pipefail
echo "PROBE arch=$(uname -m) kernel=$(uname -r) cpus=$(nproc) uid=$(id -u)"
grep PRETTY_NAME /etc/os-release
echo "PROBE node=$(node --version) npm=$(npm --version)"
echo "PROBE cpu.max=$(cat /sys/fs/cgroup/cpu.max 2>&1) memory.max=$(cat /sys/fs/cgroup/memory.max 2>&1)"
grep -E 'MemTotal|MemAvailable|SwapTotal' /proc/meminfo
df -h / /dev/shm
grep -E 'CapEff|Seccomp|NoNewPrivs' /proc/self/status
for tool in docker podman buildctl sudo curl git python3 pip3 jq zstd unzip xz ip setsid flock lsof shellcheck; do
	echo "PROBE tool $tool=$(command -v "$tool" || echo none)"
done
[[ -S /var/run/docker.sock ]] && echo 'PROBE docker-socket=yes' || echo 'PROBE docker-socket=no'
unshare --user --map-root-user true && echo 'PROBE user-namespace=ok' || echo 'PROBE user-namespace=refused'
buildctl debug workers || true
buildctl debug info || true
echo 'Names of the variables:'
compgen -e | sort | tr '\n' ' '
echo
