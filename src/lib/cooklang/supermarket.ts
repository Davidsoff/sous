import { quantityToCooklang } from './quantity';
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
}

export interface PicnicStatus {
	// 'code-sent': the sign-in waits for the code by SMS. 'unavailable': an operator setting is missing.
	state: 'unavailable' | 'disconnected' | 'code-sent' | 'connected';
	problem: string | null;
	// ISO time. Picnic blocked Sous, and Sous sends nothing to Picnic before this time.
	blockedUntil: string | null;
}

// One proposal and the next best three.
export const MAX_PROPOSALS = 4;

export interface Product {
	id: string;
	name: string;
	// As the supermarket writes it, for example "500 g". Null when Sous does not know it.
	packSize: string | null;
	// In euros. Only a product that comes from a search or a product file has it.
	price?: number;
}

// A shopping item in a review, with the amounts that are left to buy.
export interface ReviewItem extends Pick<
	ShoppingItem,
	'key' | 'name' | 'quantities' | 'optionalQuantities' | 'optionalOnly' | 'sources' | 'loose' | 'pantry'
> {
	// The product match, or null for an item without one.
	product: Product | null;
	// The household never buys this ingredient at this supermarket, so the item starts deselected.
	neverHere: boolean;
	// For a new item: the best product first, then the next best ones. Null when Sous must first ask the supermarket.
	proposals: Product[] | null;
	// The name of the matched product that the supermarket no longer has. The item is then new again.
	goneProduct: string | null;
}

export interface BasketReview {
	supermarket: Supermarket;
	items: ReviewItem[];
	// The reason why Sous cannot propose products, or null.
	proposalProblem: string | null;
	// ISO time. The supermarket blocked Sous, and Sous sends nothing to it before this time.
	blockedUntil: string | null;
	// The user can paste the address of a product.
	takesAddress: boolean;
}

export interface ProductSearch {
	products: Product[];
}

// The amounts of a review item as Cooklang text, for example "200%g". A fill compares them with the current list.
export interface NeededAmounts {
	quantities: string[];
	optionalQuantities: string[];
}

export function neededAmounts(item: Pick<ShoppingItem, 'quantities' | 'optionalQuantities'>): NeededAmounts {
	return {
		quantities: item.quantities.map((quantity) => quantityToCooklang(quantity)),
		optionalQuantities: item.optionalQuantities.map((quantity) => quantityToCooklang(quantity))
	};
}

// A shopping item of a fill, with the amounts that the user saw.
export interface FilledItem extends NeededAmounts {
	key: string;
}

// An item of the review as the user saw it. The product id is null when the user deselected the item.
export interface ReviewedItem extends FilledItem {
	productId: string | null;
	// Items with the same product share one count.
	packCount: number;
}

export interface BasketLink {
	url: string;
	// The products that the link puts in the basket.
	productIds: string[];
}

// The user opens each link in this order.
export interface BasketFill {
	links: BasketLink[];
}

export interface ProductProblem {
	productId: string;
	// Why Sous did not mark the items of this product as in basket.
	reason: string;
}

// The result at a supermarket where Sous adds the products itself.
export interface DirectFill {
	// The products that are now in the basket.
	addedCount: number;
	problems: ProductProblem[];
	// The products that Sous did not send, because it stopped after the last problem.
	notSentCount: number;
}
