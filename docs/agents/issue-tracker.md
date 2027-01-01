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

1. Create the bead: `bd create --title "<title>" --description "<body>" --acceptance "<criteria>" --type task --priority 2 --silent`. The command prints the new id.
2. For a ticket of a spec, add `--parent <epic id>`.
3. Publish the blockers first. Then give each ticket its blockers with `--deps <id>,<id>`.
4. Add the triage label: `bd label add <id> <label>`.

Put the acceptance criteria only in `--acceptance`. Do not repeat them in `--description`, because an agent reads both fields. If the issue template of a skill has an "Acceptance criteria" section, move that section into `--acceptance` and remove it from the body.

In an agent brief, give each rule in "Desired behavior" one example with an input and the expected result. Choose an input for which two readings of the rule give different results. For example: "Picnic returns only 'Chocolate' for 'milk'. No product has the word 'milk', so Sous searches with the next synonym."

Write titles and descriptions in the STE style of `docs/writing-documentation.md`.

## When a skill says "fetch the relevant ticket"

Run `node scripts/bead.mjs <id>...`. It prints the full Markdown and the comments of each bead. `bd show` cuts the cells of a table. The user normally gives the id, for example `sous-4se.2`.

## Wayfinding operations

Used by `/wayfinder`.

- **Map:** an epic. Its description holds the Notes, Decisions-so-far and Fog sections. Change it with `bd update <epic id> --description "..."`.
- **Child ticket:** a bead with `--parent <epic id>`. Put the question in the description. Put the ticket type (`research`, `prototype`, `grilling` or `task`) as a label: `bd label add <id> type:<type>`.
- **Blocking:** dependencies. A ticket is unblocked when all its blockers are closed.
- **Frontier:** `bd ready --parent <epic id>` lists open, unblocked and unclaimed tickets. Take the first one.
- **Claim:** `bd update <id> --claim` before any work.
- **Resolve:** `bd close <id> --reason "<answer>"`. Then add a short pointer (the gist and the id) to Decisions-so-far in the epic description.

## Sync

See "Git and beads" in `AGENTS.md`.
