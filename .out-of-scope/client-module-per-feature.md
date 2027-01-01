# One client module per feature

Sous does not add a client module for each feature (shopping, meal plan, pantry) that owns the request body, the use of the response and the refresh.

## Why this is out of scope

The architecture review of 2026-12-14 marked this idea as speculative. It named different patterns in the pages, but no fault that a user can see.

The pages already share `api()` and `mutate()`. A module for each feature adds a layer between the page and these helpers. The review also found that the plan body builders, such as `removeBody()`, have an interface as large as their implementation. More builders of that type add code and hide nothing.

The server must validate each JSON body in all cases, because it cannot trust the browser. Thus a shared action type does not remove that validation.

## What `ShoppingClient` owns

`ShoppingClient` (`src/lib/ui/shopping-client.ts`) is not a client module of this type. It owns state and order, not request bodies:

- the check-offs that wait for their answers
- the queue of the requests
- the newest view of the shopping list
- the refresh after a failure

The page builds each request body, and it keeps the texts, the toasts and the dialogs. The module exists because the same state in the page caused a fault (`sous-5o5`). The user tapped an item three times quickly. The answer to the first tap then ended the third tap, and the item showed as not checked for a moment.

## When to reconsider

Reconsider this if the different patterns cause a fault, or if a second client uses the same requests.

## Prior requests

- `sous-f49`: "Explore one client module per feature for requests and responses"
