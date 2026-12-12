# Dinner servings are stored twice in the week menu

The front matter of a week menu keeps the choice of the user: `dinner servings` (the week default) and `dinner servings by day` (the day overrides). Sous also writes the result as `%servings` on each dinner recipe entry, so that other Cooklang tools scale the same amounts as Sous. A new week menu gets the week default of the most recent earlier week menu that has one.

## Considered Options

- **Only the front matter.** Other Cooklang tools do not read these keys, so they scale the recipes to different amounts.
- **Only `%servings` on each entry.** Sous cannot tell a week default from a value for one dinner. Thus, a new dinner does not get the week default.
