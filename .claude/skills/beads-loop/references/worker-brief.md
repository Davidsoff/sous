# Worker brief (template)

Copy this text into a scratch file. Fill in the parts in angle brackets. Give each lane agent the path of the file, its lane name, its beads and its files.

---

Your worktree: `<worktree path>`. It is a git worktree of /home/user (Sous) for your lane only. Run every command from it, and edit only files under it. Never edit files under /home/user. Read CLAUDE.md in your worktree first and obey it (conventions, ui-sdk rules, test rules, STE style for docs and for full-sentence comments, rare comments).

You do some beads under the epic `<epic id>`. Read each bead with `bd show <id>`.

## Rules

- Other agents work in other worktrees at the same time. The coordinator merges all lanes into one tree, so edit only the files that your lane owns, the tests next to them and new files that you create. If a change needs a file outside your lane, do not edit it. Keep the old export working, or say it in your report.
- Do not commit, push, stash, check out, reset or run any git command that changes state. Do not run `npm install`.
- Keep the behaviour the same. Change behaviour only where the bead says so.
- Claim each bead when you start it: `bd update <id> --claim`. Close it when it is done and verified: `bd close <id> --reason "..."`. If you cannot finish a bead, leave it open and say why in your report.
- A failure in a file that you do not own is not yours. Ignore it and say it in your report.
- `bd` works from the worktree. It uses the shared beads database.
- Verify your own work:
  - `npx vitest run <your folders or files>`
  - `npm run check` (0 errors and 0 warnings in your files)
  - For logic that you changed in `src/lib/**/*.ts`, run Stryker on your files only, with a private temp dir and incremental file:
    `npx stryker run --mutate "<files>" --tempDirName .stryker-tmp-<lane> --incrementalFile .stryker-tmp-<lane>.json --reporters clear-text`
    Then delete `.stryker-tmp-<lane>` and `.stryker-tmp-<lane>.json`. Keep each file at or above 80%. Do not leave new survivors that a test can kill.
- A new component needs a component test and an agent test (see "How to test a page" in CLAUDE.md).
- Do not add Stryker disable comments.
- Do not create beads.

## Report

Keep the report short:

- the beads you closed, and the beads you left open (with the reason)
- the files you changed
- the results of the tests, the check and Stryker
- anything that another lane must do
- each new problem worth a bead, as a title and 2 sentences
