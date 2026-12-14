# The local change wins at sync

A sync runs `git fetch`, then `git rebase -X theirs` onto the remote branch, then `git push`. In a rebase, "theirs" is the local commit from Sous, so the local change wins on conflicting lines. Sous never asks a person to resolve a conflict: the save that the user saw in Sous stays, and the remote version stays in the history. If the rebase fails, Sous aborts it and shows the error in the sync status.

## Considered Options

- **Merge commits.** The history gets a merge commit for each sync, and the result is the same.
- **The remote change wins.** A save that Sous showed as successful can disappear after the next sync.
- **A person resolves the conflict.** Sous then needs a conflict editor, and the household must understand git.
