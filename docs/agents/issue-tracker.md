# Issue tracker: beads

Issues and specs for Sous are beads in the local beads database. Use the `bd` command for all of them. Do not use GitHub Issues, `.scratch/` files or Markdown TODO lists. Run `bd prime` for the full command reference.

## Terms

| Skill term              | Beads equivalent                                                         |
| ----------------------- | ------------------------------------------------------------------------ |
| issue, ticket           | a bead (`--type task`, `bug` or `feature`)                               |
| spec, parent issue, map | an epic (`--type epic`); its description holds the spec text             |
| sub-issue, child ticket | a bead with `--parent <epic id>`                                         |
| "Blocked by"            | a dependency: `--deps <id>` on create, or `bd dep add <issue> <blocker>` |
| triage label            | a bd label (see `triage-labels.md`)                                      |
| comment                 | `bd comments add <id> "<text>"`                                          |

## When a skill says "publish to the issue tracker"

1. Create the bead: `bd create --title "<title>" --description "<body>" --type task --priority 2 --silent`. The command prints the new id.
2. For a ticket of a spec, add `--parent <epic id>`.
3. Publish the blockers first. Then give each ticket its blockers with `--deps <id>,<id>`.
4. Add the triage label: `bd label add <id> <label>`.

Write titles and descriptions in the STE style of `CLAUDE.md` ("Writing documentation").

## When a skill says "fetch the relevant ticket"

Run `bd show <id>`. The user normally gives the id, for example `sous-4se.2`.

## Wayfinding operations

Used by `/wayfinder`.

- **Map:** an epic. Its description holds the Notes, Decisions-so-far and Fog sections. Change it with `bd update <epic id> --description "..."`.
- **Child ticket:** a bead with `--parent <epic id>`. Put the question in the description. Put the ticket type (`research`, `prototype`, `grilling` or `task`) as a label: `bd label add <id> type:<type>`.
- **Blocking:** dependencies. A ticket is unblocked when all its blockers are closed.
- **Frontier:** `bd ready --parent <epic id>` lists open, unblocked and unclaimed tickets. Take the first one.
- **Claim:** `bd update <id> --claim` before any work.
- **Resolve:** `bd close <id> --reason "<answer>"`. Then add a short pointer (the gist and the id) to Decisions-so-far in the epic description.

## Sync

The beads database syncs through `refs/dolt/data` on the git remote. `.beads/issues.jsonl` is an export only. The coordinating session exports it with each commit: `bd export -o .beads/issues.jsonl`.
