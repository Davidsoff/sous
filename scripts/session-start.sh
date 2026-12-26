#!/usr/bin/env bash
# The SessionStart hook in .claude/settings.json. It prepares the beads database and prints the bd prime context.
# A failed step does not stop the session start. Only bd prime writes to stdout, because Claude Code reads it as JSON.
set -u

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
command -v bd >/dev/null 2>&1 || exit 0

# bd warns on each call when other users can read .beads or when beads.role is not set.
# Maintainer: agents write beads in this repository and commit .beads/issues.jsonl with the work.
chmod 700 .beads >&2 || true
git config --get beads.role >/dev/null || git config beads.role maintainer >&2 || true

# A fresh clone has no database. bd bootstrap makes it from .beads/issues.jsonl and adds a Dolt remote.
# Beads travel only in .beads/issues.jsonl (AGENTS.md, "Git and beads"), so remove that remote.
fresh_clone='"action": *"jsonl-import"'
if [[ "$(bd bootstrap --dry-run --json 2>/dev/null)" =~ $fresh_clone ]]; then
	if bd bootstrap --yes >&2; then
		# With the remote, bd also removes the sync.remote line from its config file and commits that. AGENTS.md says to keep the line.
		# GIT_DIR stops the commit, and the copy puts the line back.
		config="$(mktemp)"
		cp .beads/config.yaml "$config"
		BEADS_DIR="$PWD/.beads" GIT_DIR=/dev/null bd dolt remote remove origin >&2 || true
		cat "$config" >.beads/config.yaml
		rm -f "$config"
	fi
else
	# Only the rows that are newer than the local rows replace them. Claude Code writes JSON to stdin, so name the file.
	bd import --quiet .beads/issues.jsonl >&2 || true
fi

bd prime --hook-json || true
