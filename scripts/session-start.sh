#!/usr/bin/env bash
# The SessionStart hook in .claude/settings.json. It compares the branch with main, syncs the beads database and prints the
# bd prime context. A failed step does not stop the session start. Claude Code adds stdout to the context of the session.
set -u

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
# Each git command below, also in bd, asks for no password. The limits stop a transfer that hangs.
export GIT_TERMINAL_PROMPT=0 GIT_CONFIG_COUNT=2
export GIT_CONFIG_KEY_0=http.lowSpeedLimit GIT_CONFIG_VALUE_0=1000
export GIT_CONFIG_KEY_1=http.lowSpeedTime GIT_CONFIG_VALUE_1=10

# A pull request that the server merged with a squash leaves the branch behind main.
git fetch --quiet origin main >&2 || true
behind="$(git rev-list --count HEAD..origin/main 2>/dev/null)"
if ((${behind:-0} > 0)); then
	echo "origin/main has $behind commit(s) that this branch does not have. Merge origin/main before you start new work."
fi

command -v bd >/dev/null 2>&1 || exit 0

# bd warns on each call when other users can read .beads or when beads.role is not set.
# Maintainer: agents write beads in this repository and push them to the Dolt remote.
chmod 700 .beads >&2 || true
git config --get beads.role >/dev/null || git config beads.role maintainer >&2 || true

# A fresh clone has no database, and bd bootstrap clones it from sync.remote. Without the remote, bd bootstrap makes a database
# from .beads/issues.jsonl, and each other bd command, also bd prime, makes an empty one. Such a database can never sync,
# because its history is not related to the remote. Thus the hook stops before bd makes it.
from_jsonl='"action": *"jsonl-import"'
if [[ "$(bd bootstrap --dry-run --json 2>/dev/null)" =~ $from_jsonl ]]; then
	echo "There is no beads database, because bd cannot read the Dolt remote. Do not run bd: it makes a database that can never sync. Read the beads in .beads/issues.jsonl. When the remote works, run scripts/session-start.sh."
	exit 0
fi
if ! { bd bootstrap --yes && bd dolt pull; } >&2; then
	echo "The sync of the beads failed, so the beads can be old. Run bd dolt pull to see the error, and read \"Git and beads\" in AGENTS.md."
fi

bd prime || true
