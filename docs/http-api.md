# HTTP API

This file lists the HTTP routes of the Sous server and their JSON bodies.

All routes use JSON. An error response is `{ message }` with the correct HTTP status.

| Route                             | Methods                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/api/recipes`                    | GET `{recipes: RecipeSummary[], folders}`; POST `{text, path?, title?, folder?, message?}` → 201 summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `/api/recipes/[...path]`          | GET `{text, parsed, summary}`; PUT `{text, path? (rename), message?}`; DELETE → 204                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `/api/preview`                    | POST `{text}` → `ParsedRecipe`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `/api/history/[...path]`          | GET `{history}`; `?rev=<hash>` → `{text, parsed}`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `/api/photos/[...path]`           | PUT raw image body (jpg/png/webp/heic); POST `{url}` downloads one                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `/images/[...file]`               | GET a photo from the recipe repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `/api/shopping`                   | GET `ShoppingView`; POST `{action: add-recipes\|add-items\|update\|remove\|remove-loose-item\|check\|move-to-aisle\|clear\|remove-checked, ...}` → view. The `key` of a shopping item is `ShoppingItem.key`. `check {key, checked}` checks off the shopping item, or unchecks it if `checked` is `false`. `remove-loose-item {key}` removes its loose items. `move-to-aisle {key, aisle}` writes `config/aisle.conf`                                                                                                                                                                              |
| `/api/plan/[week]`                | GET `WeekView` (week like `2026-W49`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `/api/plan`                       | POST `{action: add\|remove\|move, ...}`; `{action: 'set-dinner-servings', week, date?, servings: number\|null}` sets the dinner servings of the week, or of one day if `date` is given (`null` removes the value)                                                                                                                                                                                                                                                                                                                                                                                 |
| `/api/pantry`                     | GET/POST `{pantry, aisles}`; actions save, delete, aisles, set-aisle                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `/api/settings`                   | GET `{household: {settings: {pantrySubtraction, supermarkets}, error}, picnic: {state, problem}}`; POST `{action: 'set-pantry-subtraction', mode: 'show'\|'subtract'}` or `{action: 'set-supermarket', supermarket: 'albert-heijn'\|'picnic', on: boolean}` → the same view. The Picnic actions are below this table. `supermarkets` lists the ids of the supermarkets that are on. Sous commits the change as the user at once. If `config/sous.toml` is not TOML or has a wrong value for a different setting, the answer is 409 and Sous changes nothing.                                      |
| `/api/supermarkets/[supermarket]` | GET `BasketReview` (`src/lib/cooklang/supermarket.ts`): the supermarket and the shopping items that are left to buy, without the items that are checked off or already at home. 404 for an unknown supermarket, 409 if the supermarket is off or has no review yet (Picnic). The new items (`product` is `null`) are first. POST `{action: 'match', key, address}` saves the product of a pasted address for the shopping item → the new review. POST `{action: 'fill', items}` → `BasketFill`. See [Fill a basket](#fill-a-basket). The page `/shopping/basket/[supermarket]` shows this review. |
| `/api/sync`                       | GET `{remote, lastSync, lastError, pendingChanges, syncing}`; POST syncs now and returns the same status. `pendingChanges` is the number of files with a pending change. Without a remote, a pending change is not committed yet. With a remote, it is not committed yet or it is in a commit that Sous did not push yet. Each file counts once.                                                                                                                                                                                                                                                  |
| `/api/import`                     | POST `{url, ai?}` or `{text}` or multipart `photos` + `note` → `Draft {text, title, imageUrl, warnings, method: 'structured'\|'ai'}` (not saved)                                                                                                                                                                                                                                                                                                                                                                                                                                                  |

## Fill a basket

`items` in the body of `fill` has each item of the review, also the deselected ones:

| Field                              | Content                                                                                                                    |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `key`                              | `ReviewItem.key`                                                                                                           |
| `quantities`, `optionalQuantities` | The amounts of the review as Cooklang text, for example `["200%g"]` (`neededAmounts` in `src/lib/cooklang/supermarket.ts`) |
| `productId`                        | The id of the product, or `null` for a deselected item                                                                     |
| `packCount`                        | A whole number from 1 to 99                                                                                                |

If the items or their amounts are not the same as on the current shopping list, the answer is 409. The user then does the review again. If each `productId` is `null`, the answer is 400.

`BasketFill.links` has the links that the user opens, in their order. Each link has a `url` and a `productCount` of at most 25 at Albert Heijn. Two items with the same product make one entry, with the sum of their pack counts. Sous sends nothing to Albert Heijn itself.

## The Picnic account

`picnic` in the answer of `/api/settings` is the connection of the household with Picnic. It never holds the email address, the password, the code or the session key.

| `state`        | Meaning                                                                                                  |
| -------------- | -------------------------------------------------------------------------------------------------------- |
| `unavailable`  | An operator setting is missing. `problem` names it                                                       |
| `disconnected` | No account is connected. `problem` gives the reason if Sous cannot read the encrypted file, or is `null` |
| `code-sent`    | The sign-in waits for the code by SMS, for 10 minutes                                                    |
| `connected`    | Sous has a session key. `problem` gives the reason if Sous cannot save a new session key, or is `null`   |

These are the POST actions. Each one answers with the same view.

| Body                                          | Result                                                                                                                                         |
| --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| `{action: 'connect-picnic', email, password}` | Signs in. The new state is `code-sent`, or `connected` if Picnic asks for no code. 400 for a wrong password, 409 if Picnic is off or connected |
| `{action: 'confirm-picnic-code', code}`       | Ends the sign-in. 400 for a wrong code, 409 if Picnic is off or no sign-in waits for a code                                                    |
| `{action: 'disconnect-picnic'}`               | Deletes the session key and signs out at Picnic, or stops the sign-in. It works also while Picnic is off                                       |

If Picnic refuses the request or gives no answer, the status is 502. If Picnic blocks Sous, the status is 503.

## The uses of a shopping item

`ShoppingItem.uses` in the `ShoppingView` says when the household needs the shopping item. It holds one use for each date, in the order of the dates. The use without a date is the last one. Dates before today stay in the list.

| Field                | Content                                                                                                     |
| -------------------- | ----------------------------------------------------------------------------------------------------------- |
| `date`               | An ISO date, or `null`                                                                                      |
| `quantities`         | The required amounts to buy for that date, added up                                                         |
| `optionalQuantities` | The optional amounts to buy for that date, added up                                                         |
| `atHome`             | The part of the required amounts that the pantry covers. Always empty in the mode `show`                    |
| `optionalAtHome`     | The part of the optional amounts that the pantry covers. Always empty in the mode `show`                    |
| `covered`            | `true` if the pantry covers the whole use, also if the use has no amount. Always `false` in the mode `show` |
| `sources`            | The titles of the recipes. For a loose item in a week menu, the path of the week menu without `.menu`       |
| `loose`              | `true` if the use contains a loose item of the shopping list                                                |
| `optionalOnly`       | `true` if the use has only optional amounts. It also marks an optional ingredient without an amount         |

In the mode `subtract`, Sous splits the pantry quantity between the uses. The amounts to buy of the uses add up to the amounts to buy of the shopping item.

1. The required amounts get the pantry quantity first, in this order:
   1. The dates from today, from the earliest to the last. "Today" is the UTC date of the server, as for the expiry date in pantry subtraction.
   2. The use without a date.
   3. The dates before today, from the earliest to the last.
2. The optional amounts get the rest of the pantry quantity, in the same order.

The rules of pantry subtraction stay the same. If Sous cannot compare the units, it subtracts nothing. It does not reduce a loose item. An expired pantry item or a pantry item that runs low covers nothing. A pantry item without a quantity covers each use. A pantry item with a quantity covers a use without an amount only if the uses before it left something.

Sous finds the dates each time that it builds the view, because `.shopping-list` holds no dates:

- An ingredient from a week menu has the date of its planned dish. A day that a user wrote without a date gets its date from the week in the file name. In a file without a week in its name, that day has no date.
- Each ingredient of a recipe that is on the list on its own has the same date. It is the last date in this week or the next week on which the recipe is planned. Sous compares the path of the recipe. It does not look for the recipe inside other planned recipes.
- "This week" comes from the UTC date of the server, as in pantry subtraction. Near midnight between Sunday and Monday, it can thus differ from the week in the time zone of the household.
- An ingredient of a recipe inside another recipe has the date of the outer recipe.
- A loose item of the shopping list has no date.

If a user moves a planned dish, the next view has the new date. If a user removes a planned dish, a recipe on the list on its own has no date.

## Request bodies

Before you call an action, read the request validation in `src/lib/server/api/actions.ts`. It gives the exact body shapes.
