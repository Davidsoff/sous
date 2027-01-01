import type { Quantity } from './types';

// The amount of a recipe on the list, for the recipe servings and the yield of that recipe.
export interface ListedAmount {
	// `times` for a recipe without recipe servings: the count is then how many times to make it.
	countOf: 'times' | 'servings';
	// Null if Sous cannot use the amount.
	count: number | null;
	text: string;
}

export interface ListEntry {
	// Names this list entry in a change of the list. It stops matching when the entry changes.
	ref: string;
	kind: 'recipe' | 'menu' | 'item';
	path: string | null;
	label: string;
	quantity: Quantity | null;
	// Null for a week menu, a loose item and a recipe that does not exist.
	amount: ListedAmount | null;
	found: boolean;
	// False for a week menu that exists and that Sous cannot read.
	readable: boolean;
}

// What the household needs of a shopping item on one date.
export interface ShoppingUse {
	// An ISO date. Null for a loose item, and for a recipe or a planned dish without a date.
	date: string | null;
	// The amounts to buy. In the mode subtract, the uses add up to the amounts of the shopping item.
	quantities: Quantity[];
	optionalQuantities: Quantity[];
	// The part that the pantry covers in the mode subtract.
	atHome: Quantity[];
	optionalAtHome: Quantity[];
	// True when the pantry covers the whole use, also a use without an amount.
	covered: boolean;
	sources: string[];
	loose: boolean;
	optionalOnly: boolean;
}

// What is in the basket of one supermarket, added up. An item without an amount has no quantities.
export interface BasketAmount {
	supermarket: string;
	quantities: Quantity[];
}

export interface ShoppingItem {
	key: string;
	name: string;
	// The amounts that are left to buy, without the amounts in basket and the amounts that arrived.
	quantities: Quantity[];
	optionalQuantities: Quantity[];
	// The recipes and week menus that need this shopping item. A loose item is not a source.
	sources: string[];
	// True when the shopping item contains a loose item.
	loose: boolean;
	optionalOnly: boolean;
	checked: boolean;
	pantry: string | null;
	// One for each supermarket. Always empty for a checked item.
	inBasket: BasketAmount[];
	// One for each date, in the order of the dates. The use without a date is the last one. The uses keep the amounts in basket and the amounts that arrived.
	uses: ShoppingUse[];
}

export interface AisleGroup {
	name: string;
	items: ShoppingItem[];
}

export interface ShoppingView {
	entries: ListEntry[];
	aisles: AisleGroup[];
	atHome: ShoppingItem[];
	// The shopping items that are fully in basket. An item with a missing amount stays in its aisle.
	inBasket: ShoppingItem[];
	missing: string[];
	warnings: string[];
}

// The view after a change of the amount of a list entry, with the new ref of that entry.
export interface QuantityChange extends ShoppingView {
	updatedRef: string;
}
