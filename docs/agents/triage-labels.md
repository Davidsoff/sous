# Triage labels

The skills use five triage roles. In Sous, each role is a bd label with the same name.

| Label in mattpocock/skills | Label in beads    | Meaning                                                            |
| -------------------------- | ----------------- | ------------------------------------------------------------------ |
| `needs-triage`             | `needs-triage`    | A maintainer must evaluate this issue.                             |
| `needs-info`               | `needs-info`      | The issue waits for more information from the reporter.            |
| `ready-for-agent`          | `ready-for-agent` | The issue is fully specified. An agent can do it without a person. |
| `ready-for-human`          | `ready-for-human` | A person must do the work.                                         |
| `wontfix`                  | `wontfix`         | Nobody will do this work. Close the bead with a reason.            |

- Add a label: `bd label add <id> <label>`.
- Remove a label: `bd label remove <id> <label>`.
- List the issues with a label: `bd list --label <label>`.

When a skill names a role, use the label from this table. A bead has only one triage label at a time. Remove the old label when you add a new one.
