# Beads workflow for Sous

Run `bd prime` again after a compaction or a clear. The SessionStart hook runs it at the start of each session.

## Rules

- Track all work in beads. Create the bead before you write code, and claim it when you start.
- Keep persistent knowledge with `bd remember "insight"`. Search it with `bd memories <keyword>`.
- Git authority is in `AGENTS.md`, section "Git and beads". That section is the only source for commits, pushes and the sync of beads.

## Session close

1. Close the finished beads: `bd close <id> ... --reason "<result>"`.
2. File a bead for each piece of work that remains.
3. Run the checks that `AGENTS.md` asks for before handoff.
4. Handle git as "Git and beads" in `AGENTS.md` says. Include `.beads/issues.jsonl` in a commit. The coordinating session then runs `bd dolt push`.
5. Hand off: the changes, the validation, the bead status and any step that failed.

## Commands

| Task                        | Command                                                                                           |
| --------------------------- | ------------------------------------------------------------------------------------------------- |
| Show the work that is ready | `bd ready` (`--parent <epic id>` for one spec)                                                    |
| Show a bead                 | `node scripts/bead.mjs <id>...` (the full text; `bd show` cuts the cells of a table)              |
| List beads                  | `bd list --status=open`, `bd list --parent <id>`, `bd search <text>`                              |
| Create a bead               | `bd create --title "…" --description "…" --type task\|bug\|feature\|epic --priority 0-4 --silent` |
| Create a child bead         | add `--parent <epic id>`                                                                          |
| Give acceptance criteria    | add `--acceptance "…"`; do not repeat them in `--description`                                     |
| Claim, release              | `bd update <id> --claim`, `bd unclaim <id>`                                                       |
| Change a field              | `bd update <id> --title/--description/--notes/--design "…"`                                       |
| Add a blocker               | `bd dep add <issue> <blocker>`                                                                    |
| Show blocked beads          | `bd blocked`                                                                                      |
| Add a comment               | `bd comments add <id> "…"`                                                                        |
| Add a label                 | `bd label add <id> <label>`                                                                       |
| Close                       | `bd close <id> --reason "…"` (`--suggest-next` shows the beads that it unblocks)                  |
| Check the database          | `bd doctor`                                                                                       |

Use `bd update` to change a bead. `bd edit` opens an editor, and the agent then stops.
