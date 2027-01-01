# Check-offs are a log of lines that merges with `merge=union`

Sous writes each check-off as a new `+ name` or `- name` line in `.shopping-checked`. The last line for a name wins. Sous appends the lines. It rewrites the file only when it clears the shopping list or removes the checked items. At start, Sous adds `.shopping-checked merge=union` to `.gitattributes`. Thus, when another clone of the recipe repository changes the file, git keeps the lines from both sides. Phones that use the same Sous never cause a merge, because Sous appends the lines under its lock (ADR 0003).

## The in-basket log

`.shopping-in-basket` is a second log with `merge=union`, for the same reasons. Sous adds its line to `.gitattributes` in the commit that first writes the log. Thus a household without a supermarket gets no line. Each line has a sign, the id of the supermarket and the name of the shopping item:

| Line                       | Meaning                                                                                                                                     |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `+ albert-heijn onions{3}` | A fill added this amount. The amounts add up. An item without an amount has no braces. An item with two units gets two lines.               |
| `- albert-heijn onions`    | The user put the item back, or checked it off or unchecked it. This ends each earlier line of the name at that supermarket.                 |
| `= albert-heijn onions`    | The order arrived. All amounts from the earlier lines of the name at that supermarket arrived. They stay subtracted from the needed amount. |

The amount is the amount that the shopping list needed, not the contents of the packs. The `-` and `=` lines have no amount. Two clones can both write the same line, and git can then keep one line or two. Without an amount, the result is the same. Two clones that both write the same `+` line can count the amount one time. Then too much stays left to buy, and the review shows it.

Sous ignores a line that it cannot read. A check-off also writes the `-` lines, so an uncheck makes the whole amount left to buy again.

When an order arrives, an item without a missing amount gets a check-off. Sous writes the `=` line only for an item that still has something to come: a missing amount, or an amount in the basket of a different supermarket. "Clear list" empties the log. "Remove checked" removes the lines of names that are no longer on the list.

## Considered Options

- **The checked state in `.shopping-list`.** Another clone of the recipe repository changes the same lines as Sous. At sync, the local change wins (ADR 0005), so the check-offs from the other clone disappear.
- **The amounts in basket in `.shopping-list` or `.shopping-checked`.** Other Cooklang tools read these files, and the format has no place for an amount in basket.
