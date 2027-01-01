# The data files

This file describes the formats of the data files that Sous defines itself. For all files in the recipe repository and the time of each commit, read "What Sous writes in the recipe repository" in `README.md`. For the two shopping logs, read ADR 0006.

Sous keeps the keys that it does not know in `config/sous.toml` and `config/product-matches.toml`. A write removes the comments from these two files.

A data file that does not exist counts as empty. If a file exists but Sous cannot read it, Sous gives an error that names the file, and it does not write over the file. The shopping list needs only `.shopping-list`: for each other file, it shows a warning.

## Household settings

`config/sous.toml` holds the household settings (`src/lib/cooklang/household.ts`). Each key is optional.

| Key                  | Value                                                   | Default  | Meaning                                                                |
| -------------------- | ------------------------------------------------------- | -------- | ---------------------------------------------------------------------- |
| `pantry_subtraction` | `"show"` or `"subtract"`                                | `"show"` | The pantry subtraction mode                                            |
| `supermarkets`       | A list of ids, for example `["albert-heijn", "picnic"]` | `[]`     | The supermarkets that are on                                           |
| `prefer_organic`     | `true` or `false`                                       | `false`  | Organic products come first in the proposals and in the search results |

- If a key has a wrong value, Sous uses the default of that key only. One unknown id makes the whole `supermarkets` list wrong.
- If the file is not TOML, Sous uses the default of each key.
- `GET /api/settings` gives the reason in `household.error`.

## Product matches

`config/product-matches.toml` holds the product matches and the "never here" marks (`src/lib/cooklang/product-matches.ts`). It has one table for each supermarket and ingredient:

```toml
[albert-heijn.courgette]
id = "4164"
name = "AH Courgette"
pack_size = "per stuk"

[picnic.salt]
never_here = true
```

| Key            | Value             | Necessary                                | Meaning                                                                    |
| -------------- | ----------------- | ---------------------------------------- | -------------------------------------------------------------------------- |
| `id`           | Text              | Yes, but not in a table with only a mark | The id of the product at the supermarket                                   |
| `name`         | Text              | Yes, but not in a table with only a mark | The name of the product                                                    |
| `pack_size`    | Text              | No                                       | The pack size of the product                                               |
| `from_address` | `true` or `false` | No                                       | The product comes from a pasted address that the product file did not have |
| `never_here`   | `true` or `false` | No                                       | The household never buys the ingredient at this supermarket                |

- Sous writes the ingredient under its common name. It reads the common name first and then the synonyms. A mark counts under each of these names.
- If the file is not TOML, or if a table of the supermarket is wrong, the review of that supermarket answers 409. Sous then does not change the file.
- A match counts as new again when its product is no longer in the product file of Albert Heijn. A match with `from_address = true` does not.

## Edits of a week menu

Sous edits the text of a week menu in place (`src/lib/cooklang/menu-edit.ts` and `src/lib/cooklang/front-matter.ts`). An edit changes only the text that it must change. Comments, notes, free text, line ends and the other days stay as they are.

- When a user removes or moves a dish, Sous removes the dish and one comma next to it. The other text on the line stays.
- Sous removes a meal only if no text and no comment is left in it. It removes a day heading only if nothing is left below it. Punctuation alone does not count as text.
- A heading without a date, such as `== Monday ==`, stays as it is. Sous finds its date from the week in the file name.
- If the front matter is not simple YAML, for example a map between braces, Sous writes the front matter again. The values and the comments stay, but the spaces can change.
- If the front matter is wrong, the plan refuses each change. The shopping list shows the dishes and a warning.
- Before Sous writes, it compares the dishes in the new text with the dishes that the edit must give. If they are different, Sous refuses the edit with 409 and changes no file. Text next to a dish can cause this, for example a `{` without a `}`. A user must then correct that text in git.

## Dinner servings in a week menu

ADR 0007 gives the two keys in the front matter, the `%servings` on each dinner recipe and the default of a new week menu. The code is in `src/lib/cooklang/dinner.ts` and `src/lib/cooklang/menu-edit.ts`. The day overrides have ISO dates as keys:

```yaml
dinner servings: 3
dinner servings by day:
  2026-12-24: 6
```

- Sous also writes a day override when a user adds or moves a dish to a dinner on a day without dinner servings. "`/api/plan`" in `docs/http-api.md` gives the rule.
- If a user writes a different amount on a dish by hand, that amount wins on each page and on the shopping list. The next change of the dinner servings of that day replaces it.
