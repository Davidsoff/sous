# The recipe repository is the only store

Sous has no database. Each recipe, photo and data file is a plain file in the recipe repository, in the formats of the Cooklang tools (`.cook`, `.shopping-list`, `.shopping-checked`, `aisle.conf`, `pantry.conf`, `.menu`). Git gives the version history and the author of each change. Other Cooklang tools, for example CookCLI, read the same files. Sous keeps only an index in memory and builds it again after each pull.
