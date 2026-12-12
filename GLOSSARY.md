# Sous

Sous is a self-hosted recipe manager for one household. This glossary gives the one correct term for each domain concept.

## People and storage

**Household**:
The people who share one Sous and one **recipe repository**, and who sign in through the same forward-auth proxy.
_Avoid_: Family, team, tenant, user group

**Recipe repository**:
The git repository that holds the recipes, the photos and the **data files** of a **household**. It is not the code repository of Sous.
_Avoid_: Recipe repo, data repo, repository (alone)

**Data file**:
A file in the **recipe repository** that is not a recipe or a photo: the **shopping list**, the **check-offs**, the aisle list, the pantry and the **week menus**.
_Avoid_: Config file, state file

## Planning

**Meal plan**:
All **week menus** of a **household** together.
_Avoid_: Plan (alone), planner

**Week menu**:
The meals of one ISO week in the **meal plan**, with the meals of each day.
_Avoid_: Weekly plan, menu (alone), week plan

**Dinner servings**:
The number of servings to cook for the dinner of one day in a **week menu**. The **week default** applies to each day, and a **day override** replaces it for one date.
_Avoid_: Portions, people count

## Shopping

**Shopping list**:
The items that the **household** wants to buy, from recipes, **week menus** and free text.
_Avoid_: Grocery list

**Check-off**:
The record that an item on the **shopping list** is bought, or is no longer bought. A later check-off for the same item replaces an earlier one.
_Avoid_: Tick, checked state, done
