# The supermarket module

This file describes the internals of `src/lib/server/supermarket/`. The module makes the review of the shopping items that are left to buy. For the requests, the answers and the behavior that a user sees, read `docs/http-api.md`. For the product matches, read [the data files](data-files.md#product-matches). The reasons are in ADR 0012 and ADR 0013. The two rules for requests to Picnic are in `AGENTS.md`.

## The files

| File                   | Content                                                                                                              |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `index.ts`             | The interface of the module. Each operation for one supermarket first checks that the supermarket is on              |
| `adapter.ts`           | The type of an adapter. An adapter has web links or a direct basket, not both                                        |
| `adapters.ts`          | The adapter of each supermarket. Only the adapters, their own files and the Picnic sign-in know a single supermarket |
| `review.ts`            | The order of the items in the review                                                                                 |
| `proposals.ts`         | The product, the proposals and the search results of an item                                                         |
| `ranking.ts`           | Finds the products for the words of an ingredient, and puts the best one first                                       |
| `matches.ts`           | Reads and writes the product matches                                                                                 |
| `fill.ts`              | The checks before a fill, and the direct fill                                                                        |
| `albert-heijn.ts`      | The adapter of Albert Heijn: product addresses and web links                                                         |
| `product-file.ts`      | The products of Albert Heijn                                                                                         |
| `picnic.ts`            | The adapter of Picnic: the direct basket                                                                             |
| `picnic-client.ts`     | Each request to Picnic, as one method of `PicnicClient`. It maps each error of `picnic-api` to a `PicnicError`       |
| `picnic-connection.ts` | The one Picnic account of the household: the sign-in, the session key, the block and the lock                        |
| `picnic-results.ts`    | The search results of Picnic                                                                                         |

## Albert Heijn

- `product-file.ts` downloads the public daily product file of Checkjebon. It keeps only the Albert Heijn part, in memory.
- The download occurs only when a user opens or changes a review, or searches, and the copy is older than 24 hours. After a failed download, the next try is after 5 minutes at the earliest.
- The product file is complete. Thus a product that is not in it is gone, and its item counts as new again.

## Picnic

- `PicnicConnection.request()` runs one request at a time. The sign-in and the sign-out have their own methods and use the same lock.
- After a block, `PicnicConnection` stops all requests for one hour, also the sign-in, and also after a restart.
- If Picnic refuses the session key, `request()` deletes the key.
- `PicnicConnection` keeps the session key, the device id and the end of the block in an encrypted file outside the recipe repository (`src/lib/server/secret-file.ts`).
- `picnic-results.ts` keeps the search results in memory for 24 hours. The catalog has only these results, so it is not complete, and a product match at Picnic never counts as gone.
- The review never sends a search. The page searches for one item at a time (`proposal-search.svelte.ts`).
- A fill adds one product, then saves its items as in basket, then adds the next one. Thus a crash loses the state of one product at most.
