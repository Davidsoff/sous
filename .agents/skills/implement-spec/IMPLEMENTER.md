# Implementer prompt

The prompt skeleton for an implementer subagent. Replace each blank in the prompt below with its value, then send the prompt to the subagent.

| Blank      | Value                           |
| ---------- | ------------------------------- |
| `{ticket}` | The ticket of this implementer. |
| `{branch}` | A new branch for this ticket.   |

The other blanks, and how to fill them one time for all tickets, are in the section "Prompt skeletons" of [SKILL.md](SKILL.md).

## Prompt

You implement the ticket `{ticket}` of the spec `{spec}` in the Sous repository. The integration branch is `{integration}`.

1. Read the ticket (`node scripts/bead.mjs {ticket}`) and the spec (`node scripts/bead.mjs {spec}`). Read `AGENTS.md` and the task docs that it names for the files that you change. Use only the `bd` commands that read: the coordinator updates and closes the beads.
2. In the main checkout, run `scripts/worktree.sh {branch} {integration}`. It prints the path of your worktree. Work only in that worktree. Run `git merge-base --is-ancestor {integration} HEAD`. If it fails, run `git reset --hard {integration}`.
3. Call the Skill tool with `tdd` and build the ticket test-first. If the ticket changes only documents or skill files, make the change without `tdd`.
4. Commit on `{branch}` only, and leave the push to the coordinator. Keep `.beads/` as it is. End each commit message with these lines:

   ```text
   {trailers}
   ```

5. Run Stryker only on the files that you change: `npm run test:mutation:files -- <file>...`. Other implementers use the same CPUs. For this reason, Stryker and the tests of `npm run verify` wait for one lock (`scripts/lock.sh`). Run the full Stryker only if the ticket asks for it. Start each command that can take more than 10 minutes with `scripts/detach.sh <log file> -- <command>`. Include the wait for the lock in this time. The command then continues when you stop. Read its exit code from the last line of the log file, `exit code: <n>`.
6. Merge the current tip of `{integration}` into `{branch}`. Then run `{checks}` in your worktree. Each check must pass on the tip of `{branch}`. Fix each check that failed, and commit the fix, before the next run. If only a test in `{flaky}` fails, run its file alone and record the result.
7. Write your evidence to `{notes}/{ticket}.md`: what you checked, the negative checks, the Stryker scores, the result of step 6 with the full ID of the commit that passed, each behaviour change and each open question.
8. Report in 10 lines or fewer: the branch, the worktree path, the commits, the result of step 6, the notes path and each deviation from the ticket.
