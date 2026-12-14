import type { Quantity } from './types';

// The source of a loose item, and the aisle of a shopping item that the aisle list does not name.
export const ADDED_BY_HAND = 'Added by hand';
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
	sources: string[];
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
