import type { Quantity } from './types';

// The aisle of a shopping item that the aisle list does not name.
export const OTHER = 'Other';

export interface ListEntry {
	index: number;
	kind: 'recipe' | 'menu' | 'item';
	path: string | null;
	label: string;
	quantity: Quantity | null;
	found: boolean;
}

export interface ShoppingItem {
	key: string;
	name: string;
	quantities: Quantity[];
	optionalQuantities: Quantity[];
	// The recipes and week menus that need this shopping item. A loose item is not a source.
	sources: string[];
	// True when the shopping item contains a loose item.
	loose: boolean;
	optionalOnly: boolean;
	checked: boolean;
	pantry: string | null;
	// Every normalized name merged into this shopping item, so check-offs under a synonym can be undone.
	names: string[];
}

export interface AisleGroup {
	name: string;
	items: ShoppingItem[];
}

export interface ShoppingView {
	entries: ListEntry[];
	aisles: AisleGroup[];
	atHome: ShoppingItem[];
	missing: string[];
	warnings: string[];
}
