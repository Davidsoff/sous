#!/usr/bin/env bash
# Usage: scripts/worktree.sh <new branch> <base branch>. Makes $WT_ROOT/<new branch> (default WT_ROOT: "wt" next to
# the main checkout) from the tip of the base branch, with node_modules and .tools, and prints its path.
set -euo pipefail

if (($# != 2)); then
	echo "Usage: scripts/worktree.sh <new branch> <base branch>" >&2
	exit 2
fi
branch="$1"
base="$2"

# The main checkout, also when this script runs in a worktree.
main="$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")"
root="${WT_ROOT:-$(dirname "$main")/wt}"
dir="$root/${branch//\//-}"

if ! tip="$(git -C "$main" rev-parse --verify --quiet "refs/heads/$base^{commit}")"; then
	echo "worktree: no local branch named $base." >&2
	exit 1
fi
if git -C "$main" rev-parse --verify --quiet "refs/heads/$branch" >/dev/null; then
	echo "worktree: the branch $branch exists. Give a new branch name." >&2
	exit 1
fi
if [[ -e "$dir" ]]; then
	echo "worktree: $dir exists. Remove it or give a different branch name." >&2
	exit 1
fi

mkdir -p "$root"
git -C "$main" worktree add --quiet -b "$branch" "$dir" "$tip" >&2
# A failed install removes the worktree and the branch, so a second attempt can start again.
cleanup() {
	git -C "$main" worktree remove --force "$dir" >&2 || true
	git -C "$main" branch -D "$branch" >&2 || true
}
trap cleanup ERR

if [[ -e "$main/.tools" ]]; then
	ln -s "$main/.tools" "$dir/.tools"
else
	echo "worktree: $main/.tools is missing. The tests work, but lint:infra and lint:editorconfig do not. Run npm run tools:install in $main." >&2
fi
(cd "$dir" && npm ci --prefer-offline --no-audit --no-fund >&2)

trap - ERR
echo "$dir"
