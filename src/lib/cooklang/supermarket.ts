import type { ShoppingItem } from './shopping-view';

// The ids in config/sous.toml and in the addresses. src/lib/server/supermarket has an adapter for each one.
export const SUPERMARKETS = ['albert-heijn', 'picnic'] as const;
export type SupermarketId = (typeof SUPERMARKETS)[number];

export function isSupermarketId(value: unknown): value is SupermarketId {
	return (SUPERMARKETS as readonly unknown[]).includes(value);
}

interface Supermarket {
	id: SupermarketId;
	name: string;
}

export interface SupermarketChoice extends Supermarket {
	on: boolean;
	hasReview: boolean;
}

export interface PicnicStatus {
	// 'code-sent': the sign-in waits for the code by SMS. 'unavailable': an operator setting is missing.
	state: 'unavailable' | 'disconnected' | 'code-sent' | 'connected';
	problem: string | null;
}

// A shopping item in a review, with the amounts that are left to buy.
export type ReviewItem = Pick<
	ShoppingItem,
	'key' | 'name' | 'quantities' | 'optionalQuantities' | 'optionalOnly' | 'sources' | 'loose' | 'pantry'
>;

export interface BasketReview {
	supermarket: Supermarket;
	items: ReviewItem[];
}
