#!/usr/bin/env bash
# Gives each lane agent its own git worktree, and brings its changes back to the main checkout.
# Usage: worktree.sh add <lane> | collect <lane> | remove <lane> | list
# ALLOW_DIRTY=1 lets add start from HEAD while the main checkout has changes.
# Set WT_ROOT to a folder outside the repository (default: $SCRATCH/wt, else /tmp/sous-wt).
set -euo pipefail

repo="$(git rev-parse --show-toplevel)"
root="${WT_ROOT:-${SCRATCH:-/tmp/sous}/wt}"
cmd="${1:-}"
lane="${2:-}"
wt="$root/$lane"
patches="$root/patches"

need_lane() {
	[[ -n "$lane" ]] || {
		echo "Give a lane name." >&2
		exit 2
	}
}

case "$cmd" in
add)
	need_lane
	if [[ -z "${ALLOW_DIRTY:-}" && -n "$(git -C "$repo" status --porcelain)" ]]; then
		echo "The main checkout has uncommitted changes. Commit them first, so the lane starts from them." >&2
		exit 1
	fi
	mkdir -p "$root"
	git -C "$repo" worktree add --quiet --detach "$wt" HEAD
	# Hard links: a real folder for Vite and svelte-check, with almost no extra disk.
	cp -al "$repo/node_modules" "$wt/node_modules"
	[[ -e "$repo/.tools" ]] && ln -s "$repo/.tools" "$wt/.tools"
	(cd "$wt" && npx svelte-kit sync >/dev/null)
	echo "$wt"
	;;
collect)
	need_lane
	mkdir -p "$patches"
	patch="$patches/$lane.patch"
	# The links to node_modules and .tools belong to the lane only; never stage them.
	git -C "$wt" add -A
	git -C "$wt" reset --quiet -- .tools node_modules 2>/dev/null || true
	git -C "$wt" diff --cached --binary HEAD >"$patch"
	git -C "$wt" reset --quiet
	if [[ ! -s "$patch" ]]; then
		echo "Lane $lane has no changes."
		exit 0
	fi
	git apply --stat "$patch" | tail -1
	# --3way merges a lane that started from an older HEAD, and marks real conflicts.
	git -C "$repo" apply --3way "$patch"
	echo "Applied $patch"
	;;
remove)
	need_lane
	git -C "$repo" worktree remove --force "$wt"
	;;
list)
	git -C "$repo" worktree list
	;;
*)
	echo "Usage: worktree.sh add|collect|remove <lane>, or list" >&2
	exit 2
	;;
esac
