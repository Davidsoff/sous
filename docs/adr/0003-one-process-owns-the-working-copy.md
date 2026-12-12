# One process owns the working copy

A git working copy has one writer. Thus, Sous runs as one process, with one replica and the `Recreate` strategy on a ReadWriteOnce volume. A lock in the process puts all writes and git commands in sequence. A shared volume or a distributed lock would add much complexity for one household.

## Consequences

- Do not set more than 1 replica. Two processes on the same working copy break the git commands of each other and can lose edits.
- Give the pod a grace period of 90 s. At SIGTERM, Sous commits and pushes the pending changes.
- A deploy stops the old pod before the new pod starts. Sous is not available for a short time.
