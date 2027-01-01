# HTTP API

This file lists the HTTP routes of the Sous server and their JSON bodies.

All routes use JSON. An error response is `{ message }` with the correct HTTP status.

## Recipes and photos

- `/api/recipes`: GET `{recipes: RecipeSummary[], folders}`. POST `{text, path?, title?, folder?, message?}` → 201 summary.
- `/api/recipes/[...path]`: GET `{text, parsed, summary}`. PUT `{text, path? (rename), message?}`. DELETE → 204.
- `/api/preview`: POST `{text}` → `ParsedRecipe`.
- `/api/history/[...path]`: GET `{history}`. With `?rev=<hash>`: `{text, parsed}`.
- `/api/photos/[...path]`: PUT raw image body (jpg/png/webp/heic). POST `{url}` downloads one.
- `/images/[...file]`: GET a photo from the recipe repository. 404 if the photo does not exist, 500 if Sous cannot read the file.
- `/api/import`: POST `{url, ai?}` or `{text}` or multipart `photos` + `note` → `Draft {text, title, imageUrl, warnings, method: 'structured'|'ai'}` (not saved).

## `/api/shopping`

GET `ShoppingView`. POST `{action, ...}` → the new view. The actions are `add-recipes`, `add-items`, `update`, `remove`, `remove-loose-item`, `check`, `order-arrived`, `put-back`, `move-to-aisle`, `clear` and `remove-checked`. The `key` of a shopping item is `ShoppingItem.key`.

- `check {key, checked}` checks off the shopping item, or unchecks it if `checked` is `false`.
- `order-arrived {supermarket}` and `put-back {key}` change [the items in basket](#the-items-in-basket).
- `update {ref, quantity}` changes the amount of a list entry → the new view with `updatedRef`, the new `ref` of that entry.
- `remove {ref}` removes a list entry.
- `remove-loose-item {key}` removes the loose items of the shopping item.
- `move-to-aisle {key, aisle}` writes `config/aisle.conf`.

`ref` is `ListEntry.ref`. See [The ref of an entry](#the-ref-of-an-entry).

`ListEntry.found` is `false` if the recipe or the week menu does not exist. `ListEntry.readable` is `false` if Sous cannot read the file of a week menu. The dishes of that week menu are then not on the list.

`ShoppingView.warnings` names each week menu on the list that Sous cannot read fully. If only the front matter is wrong, the dishes are on the list, but their amounts can be wrong. It also names each other data file that Sous cannot read, for example the pantry. If Sous cannot read `.shopping-list`, the answer is 500 with a message that names the file.

`ListEntry.amount` says what `quantity` means for the recipe. It is `null` for a week menu, a loose item and a recipe that does not exist. [The amount on a recipe](#the-amount-on-a-recipe) gives the rules.

- `countOf` is `servings`, or `times` if the recipe has no recipe servings. To change the entry, send `8%servings` for `servings` and `8` for `times`.
- `count` is the number of servings, or how many times to make the recipe. It is `null` if Sous cannot use the amount.
- `text` is the amount as the page shows it, for example `2 l`.

## `/api/plan`

- `/api/plan/[week]`: GET `WeekView` (week like `2026-W49`). If Sous cannot read the week menu, `problem` says why, the days are empty, and each change of the week answers with an error: 409 if the front matter is wrong, or else 500. A user must then correct the file in git.
- `/api/plan`: GET the current weeks: `{weeks: WeekView[], error}`. POST `{action: 'add'|'remove'|'move', ...}`. Each change answers 409 and changes nothing if hand-written text next to a dish, such as a `{` without a `}`, would change the meaning of the dishes.
- POST `{action: 'remove', ref}` removes a planned dish. POST `{action: 'move', ref, toDate, toLabel?}` moves it. `ref` is `PlanEntry.ref`.
- `add` and `move` can also set the dinner servings. If the new meal is a dinner on a day without dinner servings, a number of servings that differs from the recipe servings becomes the day override. It then applies to each dish of that dinner. If the day has dinner servings, those win. A number that is not a whole number from 1 to 100 stays on the dish only.
- `PlanEntry.amountText` is the amount as the page shows it. `PlanEntry.cookServings` is the number of servings for the Cook link. It is `null` if cook mode must open the recipe as it is written.
- POST `{action: 'set-dinner-servings', week, date?, servings: number|null}` sets the dinner servings of the week, or of one day if `date` is given. `null` removes the value.

## The amount on a recipe

Sous reads the amount on a list entry, a planned dish or a recipe inside a recipe in one way (`src/lib/cooklang/reference-amount.ts`):

- `2` makes the recipe 2 times.
- `6%servings` makes 6 servings.
- `2%l` uses the `yield` of the recipe. With a yield of 1 l and 4 recipe servings, this is 8 servings. If the recipe has no yield in that unit, Sous uses the amounts as they are written.

A recipe without recipe servings has no number of servings for `2` or `2%l`. For `6%servings`, Sous counts it as a recipe for 1 serving.

## The ref of an entry

Each planned dish in `WeekView.days` and each list entry in `ShoppingView.entries` has a `ref`. Send it back without a change. Do not make one or read its parts.

A `ref` matches only while the entry stays the same. These changes end it:

- A different amount.
- For a planned dish, a different date or meal label.
- One more or one less equal entry in the same meal or on the list.

If a `ref` does not match, the answer is 404 and Sous changes nothing. Get the view again.

## `/api/pantry`

GET `{pantry, aisles}`. POST with the action `save`, `delete`, `aisles` or `set-aisle` answers with the same object, with the data directly after that change.

## `/api/settings`

GET `{household: {settings: {pantrySubtraction, supermarkets, preferOrganic}, error}, picnic: {state, problem, blockedUntil}}`. `supermarkets` lists the ids of the supermarkets that are on. Each POST answers with the same view:

- `{action: 'set-pantry-subtraction', mode: 'show'|'subtract'}`
- `{action: 'set-supermarket', supermarket: 'albert-heijn'|'picnic', on: boolean}`
- `{action: 'set-prefer-organic', on: boolean}`
- the actions of [the Picnic account](#the-picnic-account)

Sous commits the change as the user at once. If `config/sous.toml` is not TOML or has a wrong value for a different setting, the answer is 409 and Sous changes nothing.

## `/api/sync`

GET `{remote, lastSync, lastError, pendingChanges, syncing}`. POST syncs now and returns the same status. `pendingChanges` is the number of files with a pending change. Each file counts once. Without a remote, a pending change is not committed yet. With a remote, it is not committed yet or it is in a commit that Sous did not push yet. `lastError` first names each file that Sous could not put back after a failed change. Then it gives each failed commit, or the error of the last sync.

## `/api/supermarkets/[supermarket]`

GET `BasketReview` (`src/lib/cooklang/supermarket.ts`): the supermarket and the shopping items that are left to buy, without the items that are checked off, fully in basket or already at home. 404 for an unknown supermarket, 409 if the supermarket is off. The new items (`product` is `null` and `neverHere` is `false`) are first. An item with `neverHere: true` starts deselected. The page `/shopping/basket/[supermarket]` shows this review.

The POST actions:

- `{action: 'match', key, address}` saves the product of a pasted address for the shopping item → the new review.
- `{action: 'accept', key, productId}` and `{action: 'search', key, words?}`: see [Propose a product](#propose-a-product).
- `{action: 'set-never-here', key, neverHere: boolean}` marks the ingredient as never bought at this supermarket, or removes the mark → the new review. A saved product stays.
- `{action: 'fill', items}` → `BasketFill` (Albert Heijn) or `DirectFill` (Picnic). See [Fill a basket](#fill-a-basket).
- `{action: 'confirm', items}` puts the items in basket → the new review.

## Propose a product

A new item in `BasketReview.items` has at most 4 `proposals`, the best product first. If `proposals` is `null`, Sous must first ask the supermarket: send `search` without `words`, for one item at a time. An item with `neverHere: true` and without a product follows the same rules, but search only after the user selects it. Each `Product` has an `id`, a `name`, a `packSize` (or `null`) and, if known, a `price` in euros. Sous saves no proposal until a user accepts it.

These are the POST actions of `/api/supermarkets/[supermarket]` for proposals:

- `{action: 'accept', key, productId}`: Saves a proposal or a search result as the product match of the item → the new review. 404 if the supermarket does not have the product, or if Sous no longer has the search result.
- `{action: 'search', key, words?}`: `{products}`: at most 20 products with all the words in their name. `key` is the shopping item, because its amounts change the order. This request saves nothing.

These rules apply:

- Without `words`, `search` uses the name of the item. If no product has that name, it tries the synonyms of `config/aisle.conf` in their order, and it stops at the first one with a product. With `words`, it uses only these words. The proposals use the same order.
- `goneProduct` is the name of the matched product that the supermarket no longer has. The item then has `product: null` and proposals.
- If Sous cannot propose products, `BasketReview.proposalProblem` gives the reason. Without the product file of Albert Heijn, `accept` and `search` answer 502. The known matches, `match` and `fill` continue to work.
- `takesAddress` is `true` if the supermarket has product addresses and web links. It is `false` for Picnic, and `match` and `confirm` then answer 409.
- A pasted address of a product in the product file gets its name and its pack size from the file.

The products of Albert Heijn come from the public daily file of [Checkjebon](https://github.com/supermarkt/checkjebon). Sous sends nothing about the household in this download. If the download fails, Sous uses the old copy, and it tries again after 5 minutes at the earliest.

### The search at Picnic

- Only `search` sends a search to Picnic. `GET` of the review sends nothing.
- Sous sends only the words of the search. It keeps the result in memory for 24 hours, and the same words then give the same products without a request.
- If Picnic is not connected, `search` answers 409 and `proposalProblem` gives the reason. If Picnic refuses the session key, Sous deletes the key, and the user must connect again.
- If Picnic blocks Sous, `search` answers 503. Sous then sends nothing to Picnic for one hour, also no sign-in. `blockedUntil` of the review and of `/api/settings` is the end of that hour, or `null`. A restart of Sous or a disconnect does not end this wait.

## Fill a basket

`items` in the body of `fill` has each item of the review, also the deselected ones:

- `key`: `ReviewItem.key`.
- `quantities`, `optionalQuantities`: The amounts of the review as Cooklang text, for example `["200%g"]` (`neededAmounts` in `src/lib/cooklang/supermarket.ts`).
- `productId`: The id of the product, or `null` for a deselected item.
- `packCount`: A whole number from 1 to 99. Items with the same product share one pack count, so each of them has the same number.

If the items or their amounts are not the same as on the current shopping list, the answer is 409. The user then does the review again. If each `productId` is `null`, or if items with the same product have different pack counts, the answer is 400.

### With web links (Albert Heijn)

`BasketFill.links` has the links that the user opens, in their order. Each link has a `url` and the `productIds` that it puts in the basket, at most 25 at Albert Heijn. Items with the same product make one entry, with the pack count that they share. Sous sends nothing to Albert Heijn itself.

After the user opened the last link, the page asks if the products are in the basket. If the user goes back to the review after only some of the links, the page asks this for the items of the opened links. "Yes" sends `confirm`. Its `items` are the items of the opened links, each with `key`, `quantities` and `optionalQuantities`. Sous marks at most the amount that is still left to buy. It ignores an item that is no longer left to buy. The browser keeps the open question in its storage (`src/lib/ui/open-fill.ts`), so the question comes back after a reload. If the page cannot read the stored fill, it forgets the fill and asks the user to check the basket.

### Directly (Picnic)

Sous adds the products to the basket itself, one at a time, and answers after the last one. It only adds: it never removes a product from the basket. After each product, Sous writes its items to `.shopping-in-basket`, with the amounts of the request. An item that is checked off or removed from the list during the fill gets no line.

`DirectFill` has these fields:

- `addedCount`: The number of products that are now in the basket.
- `problems`: `{productId, reason}` for each product that is not marked. Its items stay left to buy.
- `notSentCount`: The number of products that Sous did not send, because it stopped after the last problem.

The fill follows these rules:

- After a refused product, Sous goes on with the next one.
- Sous stops after a block, a refused session key, a disconnect, or an error after which the result is not known (for example no answer in 30 seconds). These also give status 200, with the reason in `problems`.
- Sous never sends the same product again after an error. If the result is not known, the product can be in the basket, and `reason` asks the user to check the basket at Picnic.
- If Sous stops during a fill, at most one product is in the basket without a line in `.shopping-in-basket`. The page then has no result, and it asks the user to check the basket at Picnic.
- One fill at a time runs. A second fill waits for the first one, and then compares the amounts with the list. If the first fill put an item in basket, the second one gets 409.
- The fill continues if the browser closes the connection.

## The items in basket

`ShoppingItem.inBasket` in the `ShoppingView` has one entry for each supermarket: `{supermarket, quantities}`, with the sum of the amounts. An item without an amount has no `quantities`.

- An item that is fully in basket is in `ShoppingView.inBasket`, not in `aisles` or `atHome`.
- An item with a missing amount stays in `aisles`. Its `quantities` and `optionalQuantities` have only the missing amounts. The required amounts get the amounts in basket first.
- The order is: first the pantry subtraction, then the amounts in basket.
- If Sous cannot compare the units, the amount stays left to buy. A text amount such as "some" compares only with the same text.
- `order-arrived` checks off each item in the basket of that supermarket that has no missing amount. An item with a missing amount gets no check-off. The amount that arrived stays subtracted, but it is no longer in `inBasket`. An item that is also in the basket of a different supermarket gets its check-off when that order arrives too.
- `put-back` ends the amounts of the item at each supermarket, in basket or arrived. The whole amount is then left to buy. An uncheck does the same.
- If the need becomes smaller and the amounts that arrived cover it, the item is in `atHome`.
- `remove-checked` also removes the in-basket lines of names that are no longer on the list.
- Sous does not change the pantry.
- A check-off wins: a checked item has an empty `inBasket` and its whole amounts.

## The Picnic account

`picnic` in the answer of `/api/settings` is the connection of the household with Picnic. It never holds the email address, the password, the code or the session key.

`state` has one of these values:

- `unavailable`: An operator setting is missing. `problem` names it.
- `disconnected`: No account is connected. `problem` gives the reason if Sous cannot read the encrypted file or if Picnic refused the session key, or is `null`.
- `code-sent`: The sign-in waits for the code by SMS, for 10 minutes.
- `connected`: Sous has a session key. `problem` gives the reason if Sous cannot save a new session key, or is `null`.

These are the POST actions. Each one answers with the same view.

- `{action: 'connect-picnic', email, password}`: Signs in. The new state is `code-sent`, or `connected` if Picnic asks for no code. 400 for a wrong password, 409 if Picnic is off or connected.
- `{action: 'confirm-picnic-code', code}`: Ends the sign-in. 400 for a wrong code, 409 if Picnic is off or no sign-in waits for a code.
- `{action: 'disconnect-picnic'}`: Deletes the session key and signs out at Picnic, or stops the sign-in. It works also while Picnic is off.

If Picnic refuses the request or gives no answer, the status is 502. If Picnic blocks Sous, the status is 503, and `blockedUntil` gives the time until which Sous sends nothing to Picnic. During this time each sign-in answers 503. `disconnect-picnic` then deletes the session key, but it does not sign out at Picnic.

## The uses of a shopping item

`ShoppingItem.uses` in the `ShoppingView` says when the household needs the shopping item. It holds one use for each date, in the order of the dates. The use without a date is the last one. Dates before today stay in the list.

Each use has these fields:

- `date`: An ISO date, or `null`.
- `quantities`: The required amounts to buy for that date, added up.
- `optionalQuantities`: The optional amounts to buy for that date, added up.
- `atHome`: The part of the required amounts that the pantry covers. Always empty in the mode `show`.
- `optionalAtHome`: The part of the optional amounts that the pantry covers. Always empty in the mode `show`.
- `covered`: `true` if the pantry covers the whole use, also if the use has no amount. Always `false` in the mode `show`.
- `sources`: The titles of the recipes. For a loose item in a week menu, the path of the week menu without `.menu`.
- `loose`: `true` if the use contains a loose item of the shopping list.
- `optionalOnly`: `true` if the use has only optional amounts. It also marks an optional ingredient without an amount.

In the mode `subtract`, Sous splits the pantry quantity between the uses. The amounts to buy of the uses add up to the amounts to buy of the shopping item before Sous subtracts the amounts in basket and the amounts that arrived. The uses keep these amounts, because Sous does not know for which date they are.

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
