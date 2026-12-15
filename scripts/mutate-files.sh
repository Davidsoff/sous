#!/usr/bin/env bash
# Runs Stryker on the named files only: npm run test:mutation:files -- <file>...
# The incremental file goes to a new temporary directory, so reports/stryker-incremental.json stays the same.
set -euo pipefail

if (($# == 0)); then
	printf 'Usage: npm run test:mutation:files -- <file>...\n' >&2
	exit 2
fi

mutate="$(
	IFS=,
	printf '%s' "$*"
)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

npx stryker run --mutate "$mutate" --force --incrementalFile "$work/stryker-incremental.json"
