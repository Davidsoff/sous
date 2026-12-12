# Check-offs are an append-only log that merges with `merge=union`

Sous writes each check-off as a new `+ name` or `- name` line in `.shopping-checked`. The last line for a name wins. At start, Sous adds `.shopping-checked merge=union` to `.gitattributes`. Thus, git keeps the lines from all devices and clones, and check-offs from two phones in the same shop do not conflict.

## Considered Options

- **The checked state in `.shopping-list`.** Two devices change the same lines. At sync, the local change wins (ADR 0005), so the check-offs of one device disappear.
