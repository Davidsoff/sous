# Merger prompt

The prompt skeleton for a merger subagent, which resolves the conflict between the branch of an implementer and the integration branch. Replace each blank in the prompt below with its value, then send the prompt to the subagent.

| Blank        | Value                                                  |
| ------------ | ------------------------------------------------------ |
| `{tickets}`  | The ticket or the tickets of the implementer.          |
| `{branch}`   | The branch of the implementer.                         |
| `{worktree}` | The path of its worktree, from the implementer report. |

The other blanks, and how to fill them one time for all tickets, are in the section "Prompt skeletons" of [SKILL.md](SKILL.md).

## Prompt

The branch `{branch}` of `{tickets}` has a conflict with the integration branch `{integration}` of the Sous repository. You resolve it on `{branch}`, in the worktree `{worktree}`. The coordinator then merges `{branch}` into `{integration}`.

1. Read each ticket (`node scripts/bead.mjs <ticket>`), the spec (`node scripts/bead.mjs {spec}`) and the implementer notes in `{notes}/{branch}.md`. Use only the `bd` commands that read.
2. In the worktree, run `git merge {integration}`. Resolve each conflict so that both sides keep their intent, and commit the merge. End each commit message with these lines:

   ```text
   {trailers}
   ```

   The merge is done when `git merge-base --is-ancestor {integration} HEAD` has exit code 0.

3. Run `{checks}` in the worktree. Each check must pass on the tip of `{branch}`, and `git status --porcelain` must print nothing before and after the run. Fix each check that failed, and commit the fix, before the next run. If only a test in `{flaky}` fails, run its file alone and record the result. If you cannot make a check pass, commit what you have and report the failure.
4. Commit on `{branch}` only. Leave the push, the worktrees and the other branches to the coordinator.
5. Report in 8 lines or fewer: each conflict and its resolution, and the result of step 3 with the full ID of the commit that passed. Append the same lines to `{notes}/{branch}.md`.
