# Merger prompt

The prompt skeleton for a merger subagent. Replace each blank in the prompt below with its value, then send the prompt to the subagent. Run one merger at a time.

| Blank      | Value                          |
| ---------- | ------------------------------ |
| `{ticket}` | The ticket of the implementer. |
| `{branch}` | The branch of the implementer. |

The other blanks, and how to fill them one time for all tickets, are in the section "Prompt skeletons" of [SKILL.md](SKILL.md).

## Prompt

You merge the branch `{branch}` of the ticket `{ticket}` into the integration branch `{integration}`. Work in the main checkout of the Sous repository.

1. Read the ticket (`bd show {ticket}`), the spec (`bd show {spec}`) and the implementer notes in `{notes}/{ticket}.md`. Use only the `bd` commands that read.
2. Do the spec check before the merge. Read the non-test changes under `src/`: `git diff {integration}...{branch} -- src ':!*.test.ts'`. Find each change of behaviour that a user or an API caller can see. Stop without a merge, and report each such change, if one of these conditions is true:
   - The spec forbids behaviour changes.
   - The ticket does not ask for the change.
3. In the main checkout, on `{integration}`, run `git merge --no-ff {branch}`. Resolve each conflict so that both sides keep their intent. The main checkout can have an uncommitted `.beads/issues.jsonl`: keep it unstaged and unchanged. End the merge commit message with these lines:

   ```text
   {trailers}
   ```

4. Run `{checks}` in the main checkout. Each check must pass. If a check fails because of the merge, fix it in a new commit with the same lines. If only a test in `{flaky}` fails, run its file alone and record the result.
5. Leave the push, the worktrees and the branches to the coordinator.
6. Report in 8 lines or fewer: the merge commit, each conflict and its resolution, the result of step 4 and the result of the spec check. Append the same lines to `{notes}/{ticket}.md`.
