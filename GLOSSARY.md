# Sous

Sous is a self-hosted recipe manager for one household. This glossary gives the one correct term for each domain concept.

## People and storage

**Household**:
The **users** who share one Sous and one **recipe repository**, and who sign in through the same forward-auth proxy.
_Avoid_: Family, team, tenant, user group

**User**:
One person who signs in to Sous.
_Avoid_: Account, member

**Author**:
The **user** that Sous credits on a commit. Each commit has exactly one author.
_Avoid_: Committer, editor

**Recipe repository**:
The git repository that holds the **recipes**, the photos and the **data files** of a **household**. It is not the code repository of Sous.
_Avoid_: Recipe repo, recipes repo, data repo, repository (alone)

**Data file**:
A file in the **recipe repository** that is not a **recipe** or a photo: the **shopping list**, the **check-offs**, the **in-basket** log, the aisle list, the **pantry**, the household settings and the **week menus**.
_Avoid_: Config file, state file

**Working copy**:
The clone of the **recipe repository** that Sous keeps on its own disk.
_Avoid_: Clone, checkout, local repo

**Pending change**:
An edit that is not yet in the **recipe repository**. It can be uncommitted, or committed but not pushed.
_Avoid_: Unsynced change, dirty file

## Recipes

**Recipe**:
One Cooklang file in the **recipe repository**, with an optional photo that has the same name.
_Avoid_: Dish (for the file), cook file

**Recipe servings**:
The number of people that a **recipe** feeds as it is written.
_Avoid_: Yield (unless the recipe gives an amount, not people), portions

**Scale factor**:
The number by which Sous multiplies the quantities of a **recipe**.
_Avoid_: Multiplier, scale

## Planning

**Meal plan**:
All **week menus** of a **household** together.
_Avoid_: Plan (alone), planner

**Week menu**:
The **meals** of one ISO week in the **meal plan**.
_Avoid_: Weekly plan, menu (alone), week plan

**Meal**:
A labelled group of **planned dishes** on one day of a **week menu**, for example Dinner on Tuesday.
_Avoid_: Using "meal" for one **planned dish**

**Planned dish**:
One **recipe** or one **loose item** in a **meal**.
_Avoid_: Meal, plan entry, entry

**Dinner servings**:
The number of servings to cook for the dinner of one day in a **week menu**. The week default applies to each day, and a day override replaces it for one date.
_Avoid_: Portions, people count, guests

**Day label**:
A label that shows one date in the color of its day of the week, for example "Thu 24". It always has the short name of the day, and it looks the same on each page.
_Avoid_: Day tag, date badge, chip, pill

**Week rail**:
The view of the current week next to a page. It has one label for each day, with the **planned dishes** of that day.
_Avoid_: Sidebar, week strip, week overview

## Shopping

**Shopping list**:
The **shopping items** that the **household** wants to buy, from **recipes**, **week menus** and **loose items**.
_Avoid_: Grocery list

**List entry**:
A thing that a **user** puts on the **shopping list**: a **recipe**, a **week menu** or a **loose item**.
_Avoid_: Item, shopping ref

**Loose item**:
An ingredient that a **user** names by hand, not taken from a **recipe**. It can be a **planned dish** or a **list entry**. **Pantry subtraction** applies to a loose item that is a **planned dish**, but not to one that is a **list entry**.
_Avoid_: Free item, free text, plain ingredient, manual item

**Shopping item**:
One line to buy, made from the ingredients of one or more **list entries**, for example "Onions, 3".
_Avoid_: Item (alone), row, need

**Use**:
The part of a **shopping item** that the **household** needs on one date, with its amounts and its **recipes**. One use of a **shopping item** can have no date.
_Avoid_: Need, occurrence, planned day

**Aisle**:
The part of the shop where the **household** buys an ingredient. Sous groups **shopping items** by aisle.
_Avoid_: Category, section

**Common name**:
The name of an ingredient in the aisle list. A **shopping item** has the common name of its ingredient, if the aisle list has one.
_Avoid_: Canonical name, main name, display name

**Synonym**:
A different name for the ingredient of a **common name**, in the aisle list. The ingredients under a common name and its synonyms make one **shopping item**.
_Avoid_: Alias, alternative name

**Check-off**:
The record that a **shopping item** is bought, or is no longer bought. A later check-off for the same item replaces an earlier one.
_Avoid_: Tick, checked state, done

## Supermarkets

**Supermarket**:
A shop chain where the **household** can buy **shopping items** online, for example Albert Heijn or Picnic.
_Avoid_: Store, shop (for the chain), retailer, provider

**Product**:
One thing that a **supermarket** sells, in one pack size. An ingredient or a **shopping item** is not a product.
_Avoid_: Article, SKU, item

**Product match**:
The **product** that the **household** confirmed for one ingredient at one **supermarket**. Sous uses it again for later **shopping items** of that ingredient.
_Avoid_: Mapping, link, preference

**Never here**:
The mark on an ingredient that the **household** never buys at one **supermarket**. The ingredient starts deselected in each review of that **supermarket**. The mark does not remove the **product match**.
_Avoid_: Excluded, blocked, ignored

**Pack count**:
The number of packs of a **product** that Sous puts in the **basket**. **Shopping items** with the same **product** share one pack count.
_Avoid_: Quantity (that is the amount of the ingredient), number

**Basket**:
The **products** that wait in the **household**'s account at a **supermarket** for an order. It is not in Sous, and a **user** places the order at the **supermarket**.
_Avoid_: Cart, trolley, order

**Fill basket**:
To add the **products** for the selected **shopping items** to the **basket** of one **supermarket**.
_Avoid_: Export, order, send

**In basket**:
The state of a **shopping item** whose amount Sous put in the **basket** of a **supermarket**, but that is not yet at home. A **check-off** ends it. When the order arrives, Sous checks off each item without a missing amount. If the needed amount grows, only the missing amount is left to buy.
_Avoid_: Ordered, exported, pending

**Product preference**:
A **household** setting that moves some **products** up among the proposals for a new **product match**, for example organic products first. It does not change a confirmed **product match**.
_Avoid_: Filter, default product

## Pantry

**Pantry**:
A record of what the **household** has at home, with quantities, low marks and expiry dates.
_Avoid_: Stock, inventory

**Storage place**:
The place at home where the **household** keeps a **pantry** item, for example the fridge.
_Avoid_: Section, location

**Running low**:
The state of a **pantry** item whose quantity is at or below its low mark.
_Avoid_: Depleted, out of stock

**Pantry subtraction**:
A **household** setting. When it is on (`subtract`), Sous subtracts the **pantry** quantities from the **shopping items** that come from **recipes** and **week menus**, also from the **loose items** in a **week menu**. The **use** with the earliest date from today gets the **pantry** quantity first. When it is off (`show`), the **pantry** only adds a note to each **shopping item**.
_Avoid_: Pantry deduction, stock tracking

**Already at home**:
A **shopping item** that the **pantry** covers completely while **pantry subtraction** is on, or that is covered by the amounts of an order that arrived. Sous shows it in its own group, not on the main list.
_Avoid_: Hidden item, covered item, in stock
