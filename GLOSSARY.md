# Sous

Sous is a recipe manager for one household. The household keeps its recipes, week plans and shopping list as Cooklang files in a git repository.

## Language

### People

**Household**:
The group of **users** who share one **recipe repository**.
_Avoid_: Family, team, tenant

**User**:
One person who signs in to Sous.
_Avoid_: Account, member

**Author**:
The **user** that Sous credits on a commit. Each commit has exactly one author.
_Avoid_: Committer, editor

### Storage

**Recipe repository**:
The git repository that holds the recipes and data files of the **household**.
_Avoid_: Recipe repo, data repo, recipes repo

**Working copy**:
The clone of the **recipe repository** that Sous keeps on its own disk.
_Avoid_: Clone, checkout, local repo

**Pending change**:
An edit that is not yet in the **recipe repository**. It can be uncommitted, or committed but not pushed.
_Avoid_: Unsynced change, dirty file

### Recipes

**Recipe**:
One Cooklang file in the **recipe repository**, with an optional photo that has the same name.
_Avoid_: Dish (for the file), cook file

**Recipe servings**:
The number of people that a **recipe** feeds as it is written.
_Avoid_: Yield (unless the recipe gives an amount, not people), portions

**Scale factor**:
The number by which Sous multiplies the quantities of a **recipe**.
_Avoid_: Multiplier, scale

### Planning

**Week plan**:
The **meals** of the **household** for one ISO week.
_Avoid_: Menu, meal plan, planner, week menu (except for the file)

**Meal**:
A labelled group of **planned dishes** on one day of a **week plan**, for example Dinner on Tuesday.
_Avoid_: Using "meal" for one **planned dish**

**Planned dish**:
One **recipe** or one **loose item** in a **meal**.
_Avoid_: Meal, plan entry, entry

**Dinner servings**:
The number of people who eat dinner in a **week plan**. It has a week default and can change per day.
_Avoid_: Guests, people, servings (without "dinner")

### Shopping

**Loose item**:
An ingredient that a **user** names by hand, not taken from a **recipe**. It can be a **planned dish** or a **list entry**.
_Avoid_: Free item, plain ingredient, something else, manual item

**List entry**:
A thing that a **user** puts on the shopping list: a **recipe**, a **week plan** or a **loose item**.
_Avoid_: Item, shopping ref

**Shopping item**:
One line to buy, made from the ingredients of one or more **list entries**, for example "Onions, 3".
_Avoid_: Item (alone), row, need

**Aisle**:
The part of the shop where the **household** buys an ingredient. Sous groups **shopping items** by aisle.
_Avoid_: Category, section

### Pantry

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
A **household** setting. When it is on, Sous takes the quantities in the **pantry** off the **shopping items** that come from **recipes** and **week plans**. When it is off, the **pantry** only adds a note to each **shopping item**.
_Avoid_: Pantry deduction, stock tracking

**Already at home**:
A **shopping item** that the **pantry** covers completely while **pantry subtraction** is on. Sous shows it in its own group, not on the main list.
_Avoid_: Hidden item, covered item, in stock
