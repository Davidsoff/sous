# One commit per author

The author of each commit is the signed-in user, and the committer is Sous (`GIT_COMMITTER_NAME`). Thus, the history shows who made each change. Sous commits a recipe or a photo change immediately. Sous groups the edits to data files and commits them after `COMMIT_DELAY_SECONDS` (default 20) without an edit, so a shopping trip does not make a commit for each check-off. If a different user edits during the delay, Sous first commits the pending edits of the earlier user. Sous commits with `--no-verify`.
