# Only dinner has household servings

A week menu stores dinner servings: a week default and day overrides (ADR 0007). Sous writes the result as `%servings` on each dinner recipe. Breakfast, lunch and the other meals keep the recipe servings. The number of people at dinner changes from day to day. The other meals are mostly for one or two people and have no fixed pattern. A servings value for each meal would add input that most households will not use.
