---
name: implement-spec
description: 'Implement the result of /to-spec and /to-tickets in code.'
disable-model-invocation: true
---

<!-- Upstream: github.com/mattpocock/skills, skills/engineering/implement-spec/SKILL.md at commit 3e16bfae7f8810fc16e49adce5e7fe0773c79762. Sous changes this skill and does not lock it in skills-lock.json. Merge upstream changes by hand. -->

You have been provided a spec. This spec should have tickets associated with it, describing how to implement the spec.

The issue tracker should have been provided to you. If not, tell the user to run `/setup-matt-pocock-skills`.

The goal is the entire spec implemented on a single **integration branch**, with every ticket resolved the way the issue tracker closes work.

The tickets are not a list of steps. They are a **task graph** with blocking relationships between them. This means there is always a **frontier** of tickets which are ready to be grabbed.

Delegate all hands-on work, including debugging, to subagents, each started with a fresh context window. Only the merge of a tested branch (step 5) is your own work.

Communication to and from subagents should be sparse. Communicate primarily through **context pointers**: to the spec, tickets, research notes, and previous commits. Don't duplicate information already available via pointers.

Run **implementer subagents** in the background, at most 2 at one time. They share the CPUs and one test lock, so more of them mostly wait. Tickets that edit the same page or the same file run one after the other. If they are small, give them to one implementer.

## Prompt skeletons

Write each implementer prompt from [IMPLEMENTER.md](IMPLEMENTER.md) and each merger prompt from [MERGER.md](MERGER.md). Each skeleton has a table of its own blanks. These blanks are the same in both skeletons:

| Blank           | Value                                                                                                              |
| --------------- | ------------------------------------------------------------------------------------------------------------------ |
| `{spec}`        | The spec issue.                                                                                                    |
| `{integration}` | The integration branch.                                                                                            |
| `{notes}`       | The notes folder from step 2.                                                                                      |
| `{trailers}`    | The attribution lines for commit messages, from the session instructions.                                          |
| `{checks}`      | `npm run verify`. For a ticket that changes only documents, the lints that the ticket names.                       |
| `{flaky}`       | The tests that time out under CPU load, each with its bead. If there are none, delete the sentence with `{flaky}`. |

To keep each prompt short, fill the blanks that are the same for all tickets one time. Save the results as `{notes}/IMPLEMENTER.md` and `{notes}/MERGER.md`. Then each prompt names its file and gives `{checks}` and the blanks of the table in its skeleton. An implementer prompt also gives the notes for its ticket.

## Steps

1. Read the spec and tickets to understand the task graph.

2. (optional) Use an **exploration subagent** to conduct any exploration required by the tickets - relevant codebase files or external documentation. Ensure the exploration subagent can save files - it should save its markdown notes in a **notes folder** outside the repo, accessible by all future subagents. This lets **implementer subagents** focus on implementation rather than exploration.

3. Create the integration branch. If the issue tracker closes work through PRs, or the user asks for one, open a draft PR after the first merge in step 5 (a branch with no commits ahead of main can't open one), marked as closing the spec and tickets.

4. Use a fresh **implementer subagent** for each ticket, or for each group of small tickets that edit the same files. Each works in its own worktree on its own branch. Its prompt (IMPLEMENTER.md) gives its steps.

5. Once an **implementer subagent** completes, read the behaviour changes in its notes. If the spec forbids one, send the implementer back to remove it. Then make these two checks in the main checkout, for one branch at a time:

   ```bash
   git diff --quiet {branch}...{integration} -- . ':!.beads' # exit code 0: the branch has all integration changes outside .beads/
   git rev-parse {branch}                                    # the last commit that the notes name as passed
   ```

   - **Both checks are true**: merge on `{integration}`. Outside `.beads/`, the merged files are the files that passed, so do not run `{checks}` again.

     ```bash
     git merge --no-ff {branch} -m "Merge branch '{branch}' into {integration}" -m "<what the ticket changes> ({tickets})" -m "{trailers}"
     ```

   - **A check is false**: run `git merge-tree --write-tree {integration} {branch}`.
     - Exit code 0, no conflict: send the same implementer back to do steps 6 to 8 of its prompt again.
     - Exit code 1, a conflict: start a **merger subagent**. It resolves the conflict on `{branch}`. If a check still fails there, send the implementer back with the report of the merger.

     Leave the integration branch as it is until the subagent reports. Then make the two checks again.

6. If this changes the **frontier** of available tickets, start **implementer subagents** for the new tickets, up to the limit.

7. Once all tickets are complete, call the Skill tool with `code-review` on the integration branch. Give its Spec sub-agent the spec, every ticket and the notes folder. Also give it this task: report the changes of behaviour that a user or an API caller can see. Report such a change if no ticket asks for it, and also if the spec forbids it. Fix all issues raised by the code review in a single fresh **implementer subagent**.

8. If a draft PR exists, rewrite its body (keeping the closing references), comment the code review's reports on it and mark it ready for review. Otherwise, resolve each ticket the way the issue tracker closes work, and report the integration branch.

   Before you close a ticket, in this step or earlier, append its evidence to its bead: `bd update <id> --append-notes "<evidence>"`. The evidence is the main result of each check in `{notes}/{branch}.md`. A merger, if there was one, appended its results to that file. Include the negative checks, the Stryker scores, the redundancy results and the `npm run verify` result. Copy the text itself, not a path. The notes folder does not survive the cloud container, but the bead travels in `.beads/issues.jsonl`.

9. Clean up all **implementer subagent** worktrees.
