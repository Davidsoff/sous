# Fill a basket by web link, and use an unofficial API only for Picnic

No supermarket has a public API for its basket. If a supermarket has a web link that adds products, Sous uses only that link: the user opens it with their own login, and Sous holds no account. Albert Heijn has such a link. Picnic has none, so Sous signs in to Picnic through its unofficial app API. The household accepts that the terms of Picnic ban tools that search its information, that Picnic can block the account, and that the API can change without notice. The facts are in [the research](../research/supermarket-shopping-lists.md).

## Considered Options

- **Unofficial APIs for all supermarkets.** Sous could then read the Albert Heijn basket back. But it needs a login with a code from browser developer tools, one more stored secret, and it puts one more account at risk.
- **Web links only.** Sous stores no secret, but Picnic is out of reach.

## Consequences

- Sous cannot see if the products of a web link arrived. It asks the user.
- If Picnic gives no answer, Sous does not know if the product is in the basket. It stops the fill, keeps the items left to buy and asks the user to check the basket at Picnic. A second request could order the product two times.
- The links are undocumented, so a supermarket can stop them without notice.
