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
# Beads travel only in .beads/issues.jsonl (CLAUDE.md, "Git and beads"), so remove that remote.
fresh_clone='"action": *"jsonl-import"'
if [[ "$(bd bootstrap --dry-run --json 2>/dev/null)" =~ $fresh_clone ]]; then
	if bd bootstrap --yes >&2; then
		bd dolt remote remove origin >&2 || true
	fi
else
	# Only the rows that are newer than the local rows replace them. Claude Code writes JSON to stdin, so name the file.
	bd import --quiet .beads/issues.jsonl >&2 || true
fi

bd prime --hook-json || true
