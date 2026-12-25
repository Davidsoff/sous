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
3. In the main checkout, on `{integration}`, run the merge. `git merge` cannot read the message from standard input (`-F -`), so give each paragraph with its own `-m`:

   ```bash
   git merge --no-ff {branch} -m "Merge branch '{branch}' into {integration}" -m "<what the ticket changes> ({ticket})" -m "{trailers}"
   ```

   Resolve each conflict so that both sides keep their intent. The main checkout can have an uncommitted `.beads/issues.jsonl`: keep it unstaged and unchanged. The merge is done when `git rev-parse HEAD^2` prints the same commit as `git rev-parse {branch}`.

4. The implementer notes name the commit on which `{checks}` passed. Run `git diff --quiet <that commit> HEAD -- . ':!.beads'`.
   - Exit code 0: the merged files are the files that passed. Record that commit as the result of the checks, and go to step 5.
   - Exit code 1, or no commit in the notes: run `{checks}` in the main checkout. Each check must pass. The last line of `npm run verify` names each step that failed. If a check fails because of the merge, fix it in a new commit with the same trailer lines. If only a test in `{flaky}` fails, run its file alone and record the result.
5. Leave the push, the worktrees and the branches to the coordinator.
6. Report in 8 lines or fewer: the merge commit, each conflict and its resolution, the result of step 4 and the result of the spec check. Append the same lines to `{notes}/{ticket}.md`.
