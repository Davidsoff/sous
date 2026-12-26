# One client module per feature

Sous does not add a client module for each feature (shopping, meal plan, pantry) that owns the request body, the use of the response and the refresh.

## Why this is out of scope

The architecture review of 2026-12-14 marked this idea as speculative. It named different patterns in the pages, but no fault that a user can see.

The pages already share `api()` and `mutate()`. A module for each feature adds a layer between the page and these helpers. The review also found that the plan body builders, such as `removeBody()`, have an interface as large as their implementation. More builders of that type add code and hide nothing.

The server must validate each JSON body in all cases, because it cannot trust the browser. Thus a shared action type does not remove that validation.

Reconsider this if the different patterns cause a fault, or if a second client uses the same requests.

## Prior requests

- `sous-f49`: "Explore one client module per feature for requests and responses"
