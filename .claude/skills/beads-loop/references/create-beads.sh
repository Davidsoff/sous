#!/usr/bin/env bash
# Pattern for one batch of beads: an epic, child beads, and dependencies.
# Copy it to the scratchpad and edit the titles and descriptions. Do not run it as is.
set -euo pipefail

mk() { # title, priority, description, [comma-separated dependency ids]
	local args=(--parent "$EPIC" --title "$1" --type task --priority "$2" --description "$3" --silent)
	if [ -n "${4:-}" ]; then args+=(--deps "$4"); fi
	bd create "${args[@]}"
}

EPIC=$(bd create --title "<epic title>" --type epic --priority 2 --silent \
	--description "<why the epic exists and what done means>")

FIRST=$(mk "<first bead>" 2 "<files, tools, change, acceptance check>")
SECOND=$(mk "<bead that needs the first>" 2 "<files, tools, change, acceptance check>" "$FIRST")

echo "$EPIC $FIRST $SECOND"
bd ready
