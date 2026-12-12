---
name: beads-loop
description: Runs a work loop on beads with subagents. Review the code (or read the open beads), file beads for the findings, give the beads to parallel subagents in lanes that do not share files, verify and commit each batch, then review again until a round files no new beads. Use when the user asks to "create beads and delegate them", "set the agents loose on the open beads", "keep going until there are no new beads", or to run review, refactor, fix or mutation-triage rounds on Sous.
---

# Beads loop

This skill describes how the coordinating session runs a loop of work on beads with subagents. The coordinator plans, files beads, starts agents, verifies and commits. Subagents do the work in one bead lane each. They never commit.

The loop stops when a round files no new beads. It also stops when the only open beads wait for a decision by a person.

## Rules

- Use beads (`bd`) for all work tracking. Do not use the session task list or Markdown TODO lists.
- File a bead before work starts. Each bead names its files, its tools and its acceptance check.
- Write bead titles and descriptions in STE style (see "Writing documentation" in `CLAUDE.md`).
- Each lane agent works in its own git worktree (see "Worktrees" below). It never edits the main checkout.
- A subagent edits only the files of its lane. Two agents that run at the same time never own the same file. The worktrees prevent clashes in the tree and in the test runs, but two lanes that change the same file still give a merge conflict.
- A subagent never commits, pushes, stashes, resets or checks out. Only the coordinator changes git state, and it brings the lane changes back with `worktree.sh collect`.
- A subagent does not create beads. It reports new problems, and the coordinator files beads for them.
- Do not file a bead for a change that needs a decision by a person. File it, leave it open, and ask the person.
- Do not repeat a finding that an earlier round fixed or rejected. Put those lists in the review brief.

## The loop

1. **Find the work.**
   - If open beads exist, run `bd ready` and `bd list --status=open`.
   - Else run a review round (see "Review round" below).
2. **File the beads.** Put them under one epic. Use `--deps` for order. Run the script from `references/create-beads.sh` as a pattern.
3. **Plan the lanes.** Group the ready beads into lanes. A lane is one subagent that does its beads in sequence. Give each lane a list of files it owns and files it must not edit.
4. **Make the worktrees.** Commit the main checkout first, because a worktree starts from `HEAD`. Then run `references/worktree.sh add <lane>` once per lane. It prints the worktree path.
5. **Start the lanes.** Start one background subagent per lane in one message. Use the brief in `references/worker-brief.md`, and give each lane its worktree path.
6. **Wait.** Do not poll. Each subagent reports when it finishes. Record each report in a scratch notes file.
7. **Handle each report.**
   - File a bead for each new problem that the report names and that is worth a change.
   - Run `references/worktree.sh collect <lane>`. It applies the lane changes to the main checkout with `git apply --3way` and stages them. Resolve a conflict at once, then run `worktree.sh remove <lane>`.
   - Start a lane for a new bead at once if its files are free. Else put it in the next wave.
   - Fix a very small finding yourself (a few lines) if its files are free. File the bead first.
8. **Verify the batch** when all lanes of the wave are finished:

   ```bash
   npx vitest run          # all tests pass
   npm run check           # 0 errors, 0 warnings
   npm run build           # exit 0
   git status --short      # no stray files (temp dirs, scratch tests)
   ```

   When `npm run verify` exists, run it instead.

9. **Commit and push the batch** to `main` (the user authorized this for Sous). Export the beads first: `bd export -o .beads/issues.jsonl`. Write one commit per batch. Add the attribution lines that the session gives.
10. **Review again.** Run a review round on the code that the batch changed. Make each round stricter and narrower than the round before.
11. **Stop** when a round files no new beads. Report the result and the open decisions to the user.

## Review round

- Start up to 3 read-only review subagents in parallel, one per area. For Sous, use these areas:
  - server (`src/lib/server`, hooks, route handlers)
  - domain and browser helpers (`src/lib/cooklang`, `src/lib/ui`, `src/service-worker`)
  - components and pages (`src/lib/components`, `src/routes/**/*.svelte`)
- After round 2, use one reviewer for the diff of the last batch only.
- Use the brief in `references/review-brief.md`. Fill in what earlier rounds did and rejected.
- Ask for proof: a file and line, a scratch test or a measurement. A finding with no proof is not a bead.

## Worktrees

`references/worktree.sh` manages one worktree per lane. Set `SCRATCH` to the session scratchpad, so the worktrees are outside the repository. Tools such as Prettier and ESLint then do not see them.

| Command          | What it does                                                                                                                                                                                                                                         |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `add <lane>`     | Makes a detached worktree at `HEAD` in `$SCRATCH/wt/<lane>`. It copies `node_modules` as hard links, links `.tools` and runs `svelte-kit sync`. It refuses to start when the main checkout has uncommitted changes (`ALLOW_DIRTY=1` overrides this). |
| `collect <lane>` | Writes the lane changes, new files included, to `$SCRATCH/wt/patches/<lane>.patch`. Then it applies the patch to the main checkout with `git apply --3way`.                                                                                          |
| `remove <lane>`  | Deletes the worktree.                                                                                                                                                                                                                                |
| `list`           | Shows all worktrees.                                                                                                                                                                                                                                 |

- Do not use a symbolic link for `node_modules`. Vite then refuses the test setup file, svelte-check reports false errors, and `svelte-kit sync` writes `node_modules/$app` into the main checkout.
- The beads database is shared. `bd` in a worktree finds the database of the main checkout.
- If a lane stops on a rate limit, keep its worktree. The agent continues in the same path.
- Collect each lane when it reports. A later lane then starts from a `HEAD` that holds the earlier work only if you commit before `add`.

## Uncommitted work and the Stop hook

The Stop hook asks for a commit when the tree has changes. While agents work, the tree is not verified, so do not commit to `main`. Back up the tree to a WIP branch without a change to the index or `main`. `$SCRATCH` is the session scratchpad directory.

```bash
T=$(mktemp -u "$SCRATCH/idx.XXXX")
GIT_INDEX_FILE=$T git read-tree HEAD && GIT_INDEX_FILE=$T git add -A \
  && C=$(GIT_INDEX_FILE=$T git commit-tree "$(GIT_INDEX_FILE=$T git write-tree)" -p HEAD -m "WIP snapshot: <batch> (not verified)") \
  && git push -q -f origin "$C:refs/heads/wip/ui-batch-2"
rm -f "$T"
```

Set `GIT_INDEX_FILE` on each command. Do not export it, because a stale exported value makes `git status` show every file as deleted. Add the session's attribution lines to the `-m` message.

## Rate limits and restarts

- If a subagent stops on a rate limit, wait for the reset time. Then send it a message with `SendMessage` to continue. Do not start a new agent for the same bead, because the old agent keeps its context and its partial edits.
- After a restart or a context reset, run `bd prime`, then `bd list --status=in_progress` and `bd ready`. The beads tell you where the work stopped.

## Equivalent mutants and dead code

When Stryker keeps a mutant that no test can kill, first check if the code is redundant. Remove redundant code. Keep a line only if it has a reason that a test cannot see (for example `timer.unref()`). Do not add Stryker disable comments unless the user asks for them.

## Report to the user

At the end of the loop, give:

- one table row per round: what it found and the commit hash
- the behaviour changes the user can see
- the open beads that wait for a decision, each as one question
