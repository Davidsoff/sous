# Shopping lists at Dutch supermarkets

<!-- cspell:dictionaries nl-nl -->
<!-- cspell:ignore mijnlijst strikedthrough deassembleren decompileren scrapen -->

Question: how can a third-party, self-hosted web app put a shopping list into Albert Heijn (AH), Picnic and Jumbo in the Netherlands?

Date of the research: 2026-12-24. This document gives facts and constraints. It does not choose a design.

## Short answer

- **No supermarket has a public API for this.** No source that we found names a developer portal at AH, Picnic or Jumbo.
- **AH and Jumbo have a web link that adds products.** The Jumbo link fills the basket. The AH link probably does the same, but the sources conflict. The links are undocumented. They need product ids, so an item such as "Onions, 3" needs a product match first. The Jumbo link has little evidence.
- **Picnic has no such link.** It sells only through its app.
- **All three have unofficial clients.** Each has evidence of use in November or December 2026. The clients act as the supermarket's own app, with the login of a household member.
- **Only AH and Jumbo accept free text through that route.** Both have a shopping list with free-text items. Picnic clients fill only the cart, with product ids.
- **The terms of Picnic and Jumbo ban tools that take over or search their information.** We found no such clause at AH, but AH bans third-party access to an account.

### How to read the evidence

We did not sign in and sent no request to a supermarket. The network of the research session refused `ah.nl` and `web.archive.org`, among others. Thus these labels apply:

| Label       | Meaning                                                           |
| ----------- | ----------------------------------------------------------------- |
| (no label)  | We read the source: code, an issue, or a document on GitHub.      |
| (extract)   | We read only the text that a search engine returned for the page. |
| (secondary) | The source reports the claim, but it does not own the claim.      |
| (inference) | Our conclusion. No source states it.                              |

A statement from a client's code or issue tracker proves what its author saw. It does not prove what the supermarket supports.

## Comparison

| Subject                      | Albert Heijn                           | Picnic                                     | Jumbo                                             |
| ---------------------------- | -------------------------------------- | ------------------------------------------ | ------------------------------------------------- |
| Public API                   | None found                             | None found                                 | None found                                        |
| Partner route                | Affiliate programme, buy buttons       | Affiliate programme, no cart link          | Buy buttons                                       |
| Web link that adds products  | Yes, undocumented, in use by partners  | No                                         | Yes, undocumented, little evidence                |
| Unofficial API: destination  | Shopping list and order basket         | Cart only                                  | Shopping list and basket                          |
| Free text                    | Yes, on the shopping list              | No                                         | Yes, on the shopping list                         |
| Quantity                     | Integer, no unit                       | Integer (packs), no unit                   | List: no quantity field. Basket: a number per SKU |
| Read back items              | Yes                                    | Yes, the cart                              | Yes                                               |
| Read back check-offs         | Yes, but two clients disagree          | No check-offs exist                        | Yes                                               |
| Product search without login | Yes, with an anonymous token           | No                                         | Yes                                               |
| Login for the unofficial API | Browser login, the user copies a code  | Email, password and 2FA through the server | Browser login, the user copies a code             |
| Stored secret                | Refresh token that changes on each use | Session key that can change                | Refresh token that changes on each use            |
| Main risk in client reports  | Bot protection at login                | Blocks after many requests                 | Blocks of server addresses, terms                 |

## Albert Heijn

### Ways into AH

| Route                                 | Status                                                                                                                                                                                                                                                                                   |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| "Add to list" widget for recipe sites | [AH opened it to external sites](https://nieuws.ah.nl/albert-heijn-stelt-add-to-list-widget-open-voor-externe-receptenwebsites/) in 2016, through its partner programme (extract). That is an affiliate programme with an approval step. We did not verify that the widget still exists. |
| Buy buttons on recipe sites           | Active. See [Buy-button networks](#buy-button-networks).                                                                                                                                                                                                                                 |
| Web link `mijnlijst/add-multiple`     | Undocumented. It needs no API call. See the next section.                                                                                                                                                                                                                                |
| Share to the AH app                   | The app [turns shared Instagram videos into a recipe and a list](https://nieuws.ah.nl/albert-heijn-breidt-ai-voor-klanten-en-collegas-verder-uit/) (extract). We did not verify that it accepts plain text or a recipe URL.                                                              |
| ChatGPT                               | [For AH's own recipes only](https://nieuws.ah.nl/albert-heijn-introduceert-25000-allerhande-recepten-in-chatgpt/) (extract).                                                                                                                                                             |
| Google Assistant                      | **Closed.** It could add items to the AH list. [AH stopped it in November 2020](https://www.distrifood.nl/140387/albert-heijn-stopt-met-google-assistent) (extract).                                                                                                                     |
| Unofficial app API                    | In use by several clients. See [Unofficial API of AH](#unofficial-api-of-ah).                                                                                                                                                                                                            |

### Web link

Format: `https://www.ah.nl/mijnlijst/add-multiple?p=<product id>:<quantity>&p=<product id>:<quantity>`

- **Who opens it:** the user's browser, with the user's own AH login. The app holds no AH secret. One client says that a [logged-in browser session must open the link](https://github.com/LoyVanBeek/groceries-assistant/blob/master/src/groceries_assistant/ah/deeplink.py).
- **Input:** product ids and whole packs only. No free text and no units. The id is the number in the product URL (`wi58169` gives `58169`).
- **Destination:** probably the basket, but the sources conflict. No source tested it.
  - For the basket: [one client](https://github.com/LuukLoohuis/grosync/blob/main/src/services/ahApi.ts) says that the products arrive there after login. The page title in an archived copy is "Je winkelmandje" (your basket) (secondary: [study of 2026-10-12](https://github.com/beninhos/weekmenu-docker/blob/main/docs/superpowers/specs/2026-10-12-winkelmodules-onderzoek.md)).
  - For the shopping list: [another client](https://github.com/LoyVanBeek/groceries-assistant/blob/master/src/groceries_assistant/ah/deeplink.py) says that the link adds to the list. The path `mijnlijst` means "my list".
  - The study itself names the destination as an open question.
- **Read-back:** none.
- **Size limit:** not documented. Clients split the list at different points: [25 products](https://github.com/beninhos/weekmenu-docker/blob/main/weekmenu/services/shopping.py), because of a report that AH silently drops the rest, or [80 products](https://github.com/IAmHereHello/recept/pull/7).
- **Evidence of use:** the same study found archived copies up to 2026-10-05. One copy, of 2026-09-17, came from a commercial buy button.
- **Problem on iPhone:** the AH app takes over the link, opens, and adds nothing. The source is one project ([pull request 34](https://github.com/Denieuwerentmeesters/receptenapp/pull/34)) (extract, the page gave a 404 error to us). Its workarounds are also undocumented.

### Unofficial API of AH

The clients use `https://api.ah.nl`, the API of the AH app ([description](https://github.com/gwillem/appie-go/blob/main/doc/albertheijn_api.md)).

**Shopping list** (`/mobile-services/shoppinglist/v2/items`):

- Each account has one main list. It accepts [free text or a product id](https://github.com/gwillem/appie-go/blob/main/shoppinglist.go).
- An item has a text, an optional product id and an integer quantity. It has no unit. "Flour, 500 g" fits only as text.
- [One client](https://github.com/KixAss/home-assistant-appie) made free text its default, because the automatic product match chose wrong products ("Bolletje" became "Bolognese chips").
- The list can be read back. The field `strikedthrough` gives the check-off. The same client confirmed this with real data. A [second client](https://github.com/MipMip478/ha_appie) says that AH has no "ticked" state, and it removes the item. This conflict is open.
- [Measurements of 2026-11-10](https://github.com/helmerzNL/MealieShopper/blob/main/mealieshopper/ah.py): a new quantity replaces the old one, and 0 removes the item. The same product twice in one request gives error 409. An open order can give error 412.

**Other lists and the basket:** the named favourite lists and the order basket accept product ids only. An open issue says that an addition to a reopened order [can fail without an error](https://github.com/gwillem/appie-go/issues/18).

**Product search:** an anonymous token is sufficient. It is valid for about 7 days. The result has the product id, the title, the pack size as text ("300 g"), the price and the offer.

**Login:**

1. The user logs in at `login.ah.nl` in a browser. AH handles 2FA and the captcha there.
2. AH redirects to `appie://login-exit?code=…`. A web page cannot receive this address.
3. The user copies the code from the browser's developer tools on a computer. As an alternative, [some clients](https://github.com/gwillem/appie-go/blob/main/auth.go) put a proxy in front of the AH login page.
4. The client exchanges the code for an access token and a refresh token.

- The refresh token changes on each use. The client must store the new one, and two processes must not refresh at the same time.
- One client reports that the [login page crashes in the browser when 2FA is on](https://github.com/MipMip478/ha_appie). Its workaround is to turn 2FA off during the login.

**Blocks:**

- The login has bot protection. In June 2026 it [refused a login proxy with error 403](https://github.com/gwillem/appie-go/issues/26). In November 2026 the [login stopped again](https://github.com/gwillem/appie-go/issues/34), and a fix followed on 2026-11-23.
- We found no proof of a general block of datacenter addresses on `api.ah.nl`. One project says that its AH search [works from a cloud host](https://github.com/LuukLoohuis/grosync/blob/main/docs/supermarkt-koppeling.md) (October 2026).

**Clients:**

| Client                                                                                    | Language | Licence  | Last change |
| ----------------------------------------------------------------------------------------- | -------- | -------- | ----------- |
| [gwillem/appie-go](https://github.com/gwillem/appie-go)                                   | Go       | AGPL-3.0 | 2026-12-23  |
| [helmerzNL/MealieShopper](https://github.com/helmerzNL/MealieShopper) (AH, Picnic, Jumbo) | Python   | MIT      | 2026-12-06  |
| [MipMip478/ha_appie](https://github.com/MipMip478/ha_appie)                               | Python   | MIT      | 2026-12-02  |
| [KixAss/home-assistant-appie](https://github.com/KixAss/home-assistant-appie)             | Python   | AGPL-3.0 | 2026-09-16  |

We found no maintained TypeScript library for AH.

### Household and terms at AH

- **Sharing:** a user can [share a list or basket by link](https://www.ah.nl/informatie/app) with housemates (extract). The receiver adds it to their own list. We found no list that two accounts edit together.
- **Account** ([terms of August 2026](https://static.ah.nl/binaries/ah/content/assets/ah-nl/core/legal/alg-vw-b2c-ah-nl-2026-08-141058329.115.pdf), extract): "Uw Account is uitsluitend voor eigen gebruik. U dient er zelf voor te zorgen dat derden geen toegang krijgen tot uw Account." (Your account is only for your own use. You must make sure that third parties get no access to it.)
- **App** ([terms for self-scan and the app](https://www.ah.nl/over-ah/winkelservices/zelfscannen/voorwaarden), extract): the user may not "deassembleren, decompileren of onderwerpen aan reverse engineering" (disassemble, decompile or reverse engineer) the app.
- **Automated access:** a [comparison of terms](https://github.com/helmerzNL/MealieShopper/blob/main/docs/onderzoek-crisp.md) found no clause about scraping or tools at AH (secondary). We also found none, but we did not read the full text.

## Picnic

### Ways into Picnic

- **Affiliate programme:** it pays for new customers and orders. The only links open the app at the store, a product, a category or an order. None fills a cart (secondary: [study of 2026-10-12](https://github.com/beninhos/weekmenu-docker/blob/main/docs/superpowers/specs/2026-10-12-winkelmodules-onderzoek.md)).
- **Buy buttons:** the network in [Buy-button networks](#buy-button-networks) does not name Picnic.
- **Home Assistant:** Home Assistant has a [built-in Picnic integration](https://www.home-assistant.io/integrations/picnic/). It shows the cart as a to-do list. It searches for the text of a new item and adds the **first result**. It uses the unofficial API.
- **Unofficial app API:** see the next section.

### Unofficial API of Picnic

The clients use `https://storefront-prod.nl.picnicinternational.com/api/15`.

- **Destination:** the real cart of the account. The user completes the order in the app. We found no free-text list in the source of the two main clients.
- **Input:** a product id (`s1019822`) and an integer count of packs ([cart code](https://github.com/MRVDH/picnic-api/blob/main/src/domains/cart/service.ts)). One request can [add many products](https://github.com/MRVDH/picnic-api/issues/37).
- **Read-back:** the client can read the cart. The cart has no check-offs.
- **Search:** it needs a login. The result has the product id, the name, the price in cents and the pack size.
- **Login:** the server sends the email and an MD5 hash of the password. Then it asks for a 2FA code by SMS or email ([login code](https://github.com/MRVDH/picnic-api/blob/main/src/domains/auth/service.ts)). No browser step is necessary, so the app sees the password.
- **Session:** the client then needs only the session key. A response can contain a new key, which the client must store. The lifetime is not documented.

**Blocks and failures:**

| Date       | Event                                                                                                                                                                              |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-10-21 | Search gave error 404 and got a fix ([issue 56](https://github.com/MRVDH/picnic-api/issues/56)).                                                                                   |
| 2026-11-30 | The cart gave error 403 at times ([Home Assistant issue 195667](https://github.com/home-assistant/core/issues/195667)).                                                            |
| 2026-12-03 | Picnic refused a device id that all installations shared. A random id for each installation fixed it ([issue 196496](https://github.com/home-assistant/core/issues/196496)).       |
| 2026-12-16 | After about 450 requests in a day, search failed for about 11 hours. The official app on the same network also failed ([issue 91](https://github.com/MRVDH/picnic-api/issues/91)). |

[One client](https://github.com/helmerzNL/MealieShopper/blob/main/mealieshopper/picnic.py) tells its users that Picnic sometimes blocks server, datacenter and VPN addresses.

**Clients:**

| Client                                                                              | Language   | Licence    | Last release       |
| ----------------------------------------------------------------------------------- | ---------- | ---------- | ------------------ |
| [MRVDH/picnic-api](https://github.com/MRVDH/picnic-api)                             | TypeScript | MIT        | 5.11.1, 2026-12-23 |
| [codesalatdev/python-picnic-api](https://github.com/codesalatdev/python-picnic-api) | Python     | Apache-2.0 | 2.0.4, 2026-12-05  |

### Household and terms at Picnic

- **Sharing:** Picnic says that a household can use [one account on several phones](https://picnic.app/nl/veelgestelde-vragen) and share one basket (extract).
- **Automated access** ([terms](https://picnic.app/nl/algemene-voorwaarden/), last changed 2026-02-16 according to the [comparison of terms](https://github.com/helmerzNL/MealieShopper/blob/main/docs/onderzoek-crisp.md)): not permitted are "soft- of hardwaretools (laten) gebruiken die erop gericht zijn door Picnic toegankelijk gemaakte informatie over te nemen, te spideren, te scrapen, te doorzoeken" (the use of software or hardware tools that aim to take over, spider, scrape or search information that Picnic makes available). Sources number this article 13 or 15.
- **App:** "Je mag de app niet deassembleren, decompileren of met reverse engineering uit elkaar halen." (You may not disassemble, decompile or reverse engineer the app.) The source is the same comparison.
- **Sanction:** Picnic can block the account after misuse (same comparison).
- An unofficial client that searches products is probably a tool in the sense of this clause (inference).

## Jumbo

### Ways into Jumbo

- **Buy buttons:** see [Buy-button networks](#buy-button-networks).
- **Web link:** `https://www.jumbo.com/mandje/?add=[{"sku":"<sku>","quantity":<number>}]`, with the JSON percent-encoded.
  - [One client](https://github.com/briembra/slimmandje-recepten/blob/HEAD/lib/jumbo-list.ts) builds it and calls it "best-effort".
  - A second project says that the link [filled the basket in a desktop browser](https://github.com/Denieuwerentmeesters/receptenapp/pull/17). It did not test an iPhone (extract, the page gave a 404 error to us).
  - The link needs SKUs. It has no free text and no read-back.
- **Unofficial app API:** see the next section.

### Unofficial API of Jumbo

The current clients use one GraphQL address, `https://www.jumbo.com/api/graphql`. Older clients for `mobileapi.jumbo.com` no longer work: a test on 2026-10-24 [gave error 404](https://github.com/LuukLoohuis/grosync/blob/main/docs/supermarkt-koppeling.md).

- **Shopping list:** an item has free text **or** a SKU, and a check-off that a client can read and write ([list code](https://github.com/erwindouna/aiojumbo/blob/main/src/aiojumbo/endpoints/lists.py)). It has **no quantity**, so "Onions, 3" must be one text. The list is [separate from the basket](https://github.com/erwindouna/ha-jumbo): Jumbo orders nothing from it.
- **Named product lists:** these are a different feature from the shopping list. An item has a SKU and [a quantity in pieces](https://github.com/erwindouna/aiojumbo/blob/main/src/aiojumbo/endpoints/lists.py). It has no free text.
- **Basket:** a SKU and a quantity. A contributor [confirmed the basket operations](https://github.com/helmerzNL/MealieShopper/issues/367) with a real account on 2026-12-18.
- **Search:** no login is necessary ([aiojumbo](https://github.com/erwindouna/aiojumbo), [jumbo-php](https://github.com/NiekNijland/jumbo-php)). The result has the SKU, the title, the pack size and the price in cents. Jumbo's `robots.txt` [forbids its search page to all bots](https://github.com/LuukLoohuis/grosync/blob/main/docs/supermarkt-koppeling.md).
- **Login:** as at AH. The user logs in on a Jumbo page and copies a `jumbo://callbacks/login?code=…` address from the developer tools. This [works only on a computer](https://github.com/erwindouna/ha-jumbo). The login page [has a captcha](https://github.com/Robert-SD/jumbo-mcp).
- **Tokens:** the access token is valid for about 24 hours. Each refresh gives a new refresh token. If the client loses it, [the login ends](https://github.com/Robert-SD/jumbo-mcp), and the user must log in again.
- **Blocks:** [one client](https://github.com/helmerzNL/MealieShopper/blob/main/mealieshopper/jumbo.py) says that Jumbo sometimes blocks server and datacenter addresses. [Another](https://github.com/NiekNijland/jumbo-php) says that Jumbo may refuse networks outside the Netherlands. A third [searched from a cloud host](https://github.com/LuukLoohuis/grosync/blob/main/docs/supermarkt-koppeling.md) without a block on 2026-10-25.

**Clients:**

| Client                                                                                                               | Language   | Licence | Last change                           |
| -------------------------------------------------------------------------------------------------------------------- | ---------- | ------- | ------------------------------------- |
| [erwindouna/aiojumbo](https://github.com/erwindouna/aiojumbo) and [ha-jumbo](https://github.com/erwindouna/ha-jumbo) | Python     | MIT     | 2026-12-18 (first release 2026-12-17) |
| [Robert-SD/jumbo-mcp](https://github.com/Robert-SD/jumbo-mcp)                                                        | TypeScript | MIT     | 2026-11-22                            |
| [NiekNijland/jumbo-php](https://github.com/NiekNijland/jumbo-php) (no login)                                         | PHP        | MIT     | 2026-12-08                            |
| [RinseV/jumbo-wrapper](https://github.com/RinseV/jumbo-wrapper) (old API)                                            | TypeScript | MIT     | 2023-01-24                            |

The first release of `aiojumbo` was one week before this research. Its long-term stability is unknown.

### Household and terms at Jumbo

- **Sharing:** we found no shared household list. A user can [make a list public, and others can follow it](https://www.jumbo.com/service/voorwaarden/lijstjes) (extract).
- **Automated access** ([terms](https://www.jumbo.com/service/algemene-voorwaarden), part II, article 9.3): a ban on tools that take over information, also "via robots of op enigerlei andere wijze te spideren, scrapen, doorzoeken" (to spider, scrape or search through robots or in any other way). The quote comes from the [comparison of terms](https://github.com/helmerzNL/MealieShopper/blob/main/docs/onderzoek-crisp.md). The [version of 2025-08-26](https://www.jumbo.com/dam/service/jumbo-extra/20250826-Algemene-en-aanvullende-voorwaarden-Jumbo-B2C.pdf) has the same ban (extract).
- **Account:** the user must keep the login secret (extract). Jumbo can block the account after misuse (article 11, same comparison).

## Routes across supermarkets

### Buy-button networks

- Food Influencers United (FIU) supplies buy buttons for AH and Jumbo to [56 recipe sites](https://www.emerce.nl/wire/albert-heijn-jumbo-zetten-dubbele-stap-koopknoppen-90-online-receptverkeer-lancering-social-platform-zesty) (October 2025, extract). The site earns a commission.
- Plus joined in December 2026. The same article says that FIU has also [connected recipe apps since July 2026](https://fonkmagazine.com/artikelen/marketing/plus-klanten-kunnen-online-recepten-met-twee-kliks-in-winkelmandje-zetten-79931.html) (extract).
- We found no public conditions for a private app of one household.

### Bring

- Bring is a shopping list app. It has a [recipe import for websites](https://sites.google.com/getbring.com/bring-import-dev-guide) (extract).
- Bring's servers must read a **public** page with recipe data. A page behind a login [does not work](https://github.com/dhhyi/recipe-db/issues/8). Sous is behind Authelia.
- The import fills the list in Bring. It does not fill a supermarket's list or basket.
- Unofficial [clients for the Bring API](https://pypi.org/project/bring-api) exist (extract). We did not examine them.

### Product data without a supermarket API

[Checkjebon](https://github.com/supermarkt/checkjebon) publishes one JSON file each day, under the MIT licence. It has the name, link or id, price and pack size of about 16,000 AH and 17,000 Jumbo products. It has no Picnic data in the [description that we read](https://github.com/LuukLoohuis/grosync/blob/main/docs/supermarkt-koppeling.md) (secondary, October 2026).

## What a web page alone can do

| Method                       | Facts                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Share (`navigator.share`)    | It sends text, a URL or files to an app that the user chooses. It needs HTTPS and [a user action such as a tap](https://github.com/mdn/content/blob/main/files/en-us/web/api/navigator/share/index.md). The page cannot choose the app. [Support](https://github.com/mdn/browser-compat-data/blob/main/api/Navigator.json): Safari 12.1, Chrome for Android 61, Firefox for Android 79, desktop Chrome 128. Desktop Firefox has it off by default. |
| Copy (`clipboard.writeText`) | It copies text. It needs [HTTPS](https://github.com/mdn/content/blob/main/files/en-us/web/api/clipboard/writetext/index.md) and a user action. Chrome, Firefox and Safari [support it](https://github.com/mdn/browser-compat-data/blob/main/api/Clipboard.json).                                                                                                                                                                                   |
| Open a link                  | It can open the AH and Jumbo links above. On a phone, the supermarket's app can take over the link.                                                                                                                                                                                                                                                                                                                                                |

- Share and copy are useful only if the supermarket's app accepts the text. We found no proof that the AH, Picnic or Jumbo app accepts a pasted or shared list of several items.
- A page cannot receive the `appie://` or `jumbo://` login address (inference from the clients, which all use a workaround).

## Constraints from Sous

- [ADR 0001](../adr/0001-git-is-the-only-store.md) makes the recipe repository the only store. The unofficial routes need a private, writable place for a token that changes. The recipe repository is a git history, so a token in it stays there. Sous runs as [one process](../adr/0003-one-process-owns-the-working-copy.md), which agrees with the single-writer need of these tokens.
- One household shares Sous, but each supermarket login belongs to one account. Sous has no accounts of its own ([ADR 0002](../adr/0002-forward-auth-for-one-household.md)).
- A shopping item has a name and quantities with units. It has no product id. Each basket route needs a product match and a conversion to packs.

## Other supermarkets

The source is the [study of 2026-11-08](https://github.com/helmerzNL/MealieShopper/blob/main/docs/onderzoek-supermarkten.md), unless the row gives another one (secondary).

| Supermarket | Status                                                                                                                           |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Plus        | Web shop with a basket. FIU buy buttons since December 2026. No unofficial client for the basket.                                |
| Dirk        | No online orders. Product search works without a login.                                                                          |
| Lidl        | No online groceries. [The app gives only receipts](https://github.com/helmerzNL/MealieShopper/blob/main/docs/onderzoek-lidl.md). |
| Aldi        | No online groceries.                                                                                                             |
| Hoogvliet   | Web shop. Product data works without a login. Nobody has tested the basket.                                                      |

## Not verified

| Unknown                                                                              | What settles it                                                                                        |
| ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Do the AH and Jumbo links work today, on a computer, an iPhone and an Android phone? | Open one link with two products, with a real account, on each device.                                  |
| Does the AH link add to the basket, to the shopping list, or to both?                | Look at both in the app after the same test.                                                           |
| How many products does each link accept?                                             | Open a link with 30 products and count them.                                                           |
| Do the apps accept shared or pasted text with several lines?                         | Share and paste a list of three items into each app.                                                   |
| Does the network of the Sous server get blocks?                                      | Know if the server uses a home or a datacenter address. Then a test with one account and few requests. |
| Is the AH check-off reliable in both directions?                                     | Check off an item in the app, then read the list with a client.                                        |
| Can a private app join the AH partner programme or FIU?                              | Ask AH (`partnerprogramma@ah.nl`) and FIU.                                                             |
| What do the full current terms say?                                                  | Read the terms of all three in a browser.                                                              |
| How long does a Picnic session key stay valid?                                       | A test with a real account over some weeks.                                                            |
