# Merger prompt

The prompt skeleton for a merger subagent, which merges a branch that has a conflict with the integration branch. Replace each blank in the prompt below with its value, then send the prompt to the subagent. Run one merger at a time.

| Blank      | Value                          |
| ---------- | ------------------------------ |
| `{ticket}` | The ticket of the implementer. |
| `{branch}` | The branch of the implementer. |

The other blanks, and how to fill them one time for all tickets, are in the section "Prompt skeletons" of [SKILL.md](SKILL.md).

## Prompt

You merge the branch `{branch}` of the ticket `{ticket}` into the integration branch `{integration}`. The two branches have a conflict. Work in the main checkout of the Sous repository.

1. Read the ticket (`node scripts/bead.mjs {ticket}`), the spec (`node scripts/bead.mjs {spec}`) and the implementer notes in `{notes}/{ticket}.md`. Use only the `bd` commands that read.
2. In the main checkout, on `{integration}`, run the merge. `git merge` cannot read the message from standard input (`-F -`), so give each paragraph with its own `-m`:

   ```bash
   git merge --no-ff {branch} -m "Merge branch '{branch}' into {integration}" -m "<what the ticket changes> ({ticket})" -m "{trailers}"
   ```

   Resolve each conflict so that both sides keep their intent. The main checkout can have an uncommitted `.beads/issues.jsonl`: keep it unstaged and unchanged. The merge is done when `git rev-parse HEAD^2` prints the same commit as `git rev-parse {branch}`.

3. Run `{checks}` in the main checkout. Each check must pass. If a check fails because of the merge, fix it in a new commit with the same trailer lines. If only a test in `{flaky}` fails, run its file alone and record the result.
4. Leave the push, the worktrees and the branches to the coordinator.
5. Report in 8 lines or fewer: the merge commit, each conflict and its resolution, and the result of step 3 with the full ID of the commit that passed. Append the same lines to `{notes}/{ticket}.md`.
