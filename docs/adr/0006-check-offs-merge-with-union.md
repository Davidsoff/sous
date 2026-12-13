# Check-offs are a log of lines that merges with `merge=union`

Sous writes each check-off as a new `+ name` or `- name` line in `.shopping-checked`. The last line for a name wins. Sous appends the lines. It rewrites the file only when it clears the shopping list or removes the checked items. At start, Sous adds `.shopping-checked merge=union` to `.gitattributes`. Thus, when another clone of the recipe repository changes the file, git keeps the lines from both sides. Phones that use the same Sous never cause a merge, because Sous appends the lines under its lock (ADR 0003).

## Considered Options

- **The checked state in `.shopping-list`.** Another clone of the recipe repository changes the same lines as Sous. At sync, the local change wins (ADR 0005), so the check-offs from the other clone disappear.
